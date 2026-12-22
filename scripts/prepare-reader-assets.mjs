import { execFileSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, stat, writeFile, rm, rename, unlink, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vendorRoot = path.join(projectRoot, "public", "vendor");
const scratch = await mkdtemp(path.join(tmpdir(), "margem-reader-assets-"));

async function download(url, destination) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download reader asset (${response.status}): ${url}`);
  }
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${process.pid}.${Math.random().toString(36).slice(2)}.part`;
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
    await rename(temporary, destination);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

async function extractNpmPackage(name, version, folder) {
  const filename = `${name.replaceAll("/", "-")}-${version}.tgz`;
  const archive = path.join(scratch, filename);
  const unpacked = path.join(scratch, folder);
  await mkdir(unpacked, { recursive: true });
  await download(`https://registry.npmjs.org/${name}/-/${filename}`, archive);
  execFileSync("tar", ["-xzf", archive, "-C", unpacked, "package"], { stdio: "inherit" });
  return path.join(unpacked, "package");
}

async function copyIfMissing(source, destination) {
  try {
    await stat(destination);
    return;
  } catch {
    await mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.${process.pid}.${Math.random().toString(36).slice(2)}.part`;
    try {
      await copyFile(source, temporary);
      await rename(temporary, destination);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }
}

async function copyLicense(packageRoot, name) {
  const source = path.join(packageRoot, "LICENSE");
  try {
    await stat(source);
    await copyIfMissing(source, path.join(vendorRoot, "licenses", `${name}-LICENSE`));
  } catch {
    // Some packages publish their license outside the npm tarball.
  }
}

async function findFiles(folder, pattern) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const fullPath = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await findFiles(fullPath, pattern)));
    else if (pattern.test(entry.name)) found.push(fullPath);
  }
  return found;
}

try {
  await mkdir(vendorRoot, { recursive: true });
  const epubVersion = "0.3.93";
  const jszipVersion = "3.10.1";
  const tesseractVersion = "7.0.0";
  const epubTarget = path.join(vendorRoot, `epubjs-${epubVersion}`, "epub.min.js");
  const jszipTarget = path.join(vendorRoot, `jszip-${jszipVersion}`, "jszip.min.js");
  const tesseractTarget = path.join(vendorRoot, `tesseract-${tesseractVersion}`);
  const languages = ["eng", "por"];

  try {
    await stat(epubTarget);
  } catch {
    const epubPackage = await extractNpmPackage("epubjs", epubVersion, "epub");
    await copyIfMissing(
      path.join(epubPackage, "dist", "epub.min.js"),
      epubTarget,
    );
    await copyLicense(epubPackage, "epubjs");
  }

  try {
    await stat(jszipTarget);
  } catch {
    const jszipPackage = await extractNpmPackage("jszip", jszipVersion, "jszip");
    await copyIfMissing(path.join(jszipPackage, "dist", "jszip.min.js"), jszipTarget);
    await copyLicense(jszipPackage, "jszip");
  }

  const tesseractFiles = [
    path.join(tesseractTarget, "tesseract.min.js"),
    path.join(tesseractTarget, "worker.min.js"),
    ...languages.map((language) => path.join(tesseractTarget, "lang", `${language}.traineddata.gz`)),
  ];
  const missingTesseract = [];
  for (const file of tesseractFiles) {
    try {
      await stat(file);
    } catch {
      missingTesseract.push(file);
    }
  }
  const coreDir = path.join(tesseractTarget, "core");
  const coreAssets = [
    "tesseract-core.wasm.js",
    "tesseract-core-lstm.wasm.js",
    "tesseract-core-relaxedsimd.wasm.js",
    "tesseract-core-relaxedsimd-lstm.wasm.js",
    "tesseract-core-simd.wasm.js",
    "tesseract-core-simd-lstm.wasm.js",
    "tesseract-core.wasm",
    "tesseract-core-lstm.wasm",
    "tesseract-core-relaxedsimd.wasm",
    "tesseract-core-relaxedsimd-lstm.wasm",
    "tesseract-core-simd.wasm",
    "tesseract-core-simd-lstm.wasm",
  ];
  let needsCore = false;
  try {
    await Promise.all(coreAssets.map((name) => stat(path.join(coreDir, name))));
  } catch {
    needsCore = true;
  }

  if (missingTesseract.length || needsCore) {
    const tesseractPackage = await extractNpmPackage("tesseract.js", tesseractVersion, "tesseract");
    const corePackage = needsCore
      ? await extractNpmPackage("tesseract.js-core", tesseractVersion, "tesseract-core")
      : undefined;
    await copyLicense(tesseractPackage, "tesseract.js");

    if (missingTesseract.includes(path.join(tesseractTarget, "tesseract.min.js"))) {
      await copyIfMissing(path.join(tesseractPackage, "dist", "tesseract.min.js"), tesseractFiles[0]);
    }
    if (missingTesseract.includes(path.join(tesseractTarget, "worker.min.js"))) {
      await copyIfMissing(path.join(tesseractPackage, "dist", "worker.min.js"), tesseractFiles[1]);
    }
    if (corePackage) {
      await copyLicense(corePackage, "tesseract.js-core");
      const coreFiles = await findFiles(corePackage, /\.wasm(?:\.js)?$/);
      if (!coreFiles.length) throw new Error("Tesseract core package did not contain WebAssembly assets.");
      for (const source of coreFiles) {
        await copyIfMissing(source, path.join(coreDir, path.basename(source)));
      }
    }
  }

  for (const language of languages) {
    const target = path.join(tesseractTarget, "lang", `${language}.traineddata.gz`);
    try {
      await stat(target);
    } catch {
      await download(
        `https://tessdata.projectnaptha.com/4.0.0_fast/${language}.traineddata.gz`,
        target,
      );
    }
  }

  await writeFile(
    path.join(vendorRoot, "reader-assets.json"),
    JSON.stringify({ epubjs: epubVersion, jszip: jszipVersion, tesseract: tesseractVersion, languages }, null, 2),
  );
  process.stdout.write("Local EPUB and OCR assets are ready.\n");
} finally {
  const temporaryRoot = path.resolve(tmpdir());
  const cleanupPath = path.resolve(scratch);
  if (cleanupPath.startsWith(`${temporaryRoot}${path.sep}`)) {
    await rm(cleanupPath, { recursive: true, force: true });
  }
}
