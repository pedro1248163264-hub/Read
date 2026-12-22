# Margem

Requer Node.js 20.19+ ou 22.12+.

```sh
npm ci --include=optional
npm start
```

O app abre em http://localhost:5173. Para fechar, pressione Ctrl + C no terminal.

Para conferir a versão de produção localmente, execute `npm run build` e depois `npm run preview`.

Na primeira execução de `npm start` ou `npm run build`, o script baixa as bibliotecas do leitor EPUB e do OCR e os modelos de português e inglês. É necessário ter internet nessa primeira preparação; os arquivos ficam em `public/vendor` e as execuções seguintes podem usar os arquivos já preparados.

O GitHub Actions prepara esses arquivos automaticamente antes de publicar. Não é preciso configurar segredos, servidor ou backend. O OCR só roda quando solicitado e processa as páginas neste computador. Os arquivos de livros, anotações, preferências e progresso ficam neste navegador; limpar os dados do navegador remove essa biblioteca local.
