# Publicar o painel no GitHub Pages

1. Extraia este ZIP.
2. Coloque `index.html`, `style.css`, `panel.mjs`, `protocol.mjs` e `.nojekyll` na raiz do repositório.
3. No GitHub, abra **Settings → Pages**. Em **Build and deployment**, escolha **Deploy from a branch**, selecione **main** e **/(root)** e salve.
4. Abra a URL pública mostrada em **Pages**, normalmente `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/`.
5. Instale e abra o aplicativo do Windows do outro ZIP. Use o modo de teste antes de abrir a conta do Mercado Livre.

O site é estático. A página pública pode ser carregada por qualquer pessoa. Sem uma oferta válida e a senha daquela sessão, ela não consegue criar a resposta que o aplicativo aceita. A senha é definida no aplicativo pelo dono do PC. Use uma senha forte e exclusiva para cada sessão. Não publique senhas, ofertas nem respostas em arquivos, issues ou links públicos.

O site usa WebRTC com criptografia, conexão direta e sinalização manual por dois códigos protegidos com AES-GCM. Usa um serviço público STUN que dispensa chave, mas algumas redes não permitem a conexão direta. Esta versão não possui retransmissão TURN. O GitHub hospeda os arquivos da página. A imagem e os comandos trafegam entre os dois navegadores quando a conexão direta funciona.

[Publicação por branch](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
