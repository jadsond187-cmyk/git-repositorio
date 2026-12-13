# Controle remoto pelo celular

O serviço Render recebe a interface do celular e faz a ponte segura com um
agente que você inicia no computador. O Render não controla o próprio
computador: o agente local precisa estar aberto enquanto você usa o app.

O celular e o agente usam tokens diferentes:

- `PHONE_TOKEN`: autentica a interface aberta no celular.
- `AGENT_TOKEN`: autentica o agente que roda no computador.

Os dois tokens devem ser aleatórios, diferentes e mantidos em segredo. Nunca
os salve no repositório.

## Publicar no Render

Crie um **Web Service** usando a branch `controle-portatil` deste repositório
e configure:

- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Environment:** `AGENT_TOKEN` e `PHONE_TOKEN`, cada um com um segredo
  aleatório distinto de pelo menos 32 caracteres.

Gere cada token no seu computador com este comando e execute-o duas vezes:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Guarde os valores em um gerenciador de senhas. O Render fornece a variável
`PORT` automaticamente.

## Preparar o computador

No computador que você quer controlar, em uma janela PowerShell na raiz do
repositório:

```powershell
py -m pip install -r ".\server\python\requirements.txt"
$env:RENDER_URL = "https://controle-portatio-3.onrender.com"
$env:AGENT_TOKEN = "O-MESMO-AGENT_TOKEN-CONFIGURADO-NO-RENDER"
node ".\server\agent.js"
```

Se a URL exibida no painel do Render for diferente, substitua o valor de
`RENDER_URL` pelo endereço atual do seu serviço.

Mantenha essa janela aberta e deixe o computador na sessão de usuário que quer
controlar. O agente faz uma conexão de saída com o Render; não é necessário
abrir portas no roteador. Ele tenta reconectar automaticamente se a conexão
cair.

Serviços Render gratuitos podem suspender após períodos sem atividade; para
uso contínuo, confira as limitações do plano escolhido.

## Conectar o celular

Abra a URL HTTPS do seu Web Service Render no celular e informe o
`PHONE_TOKEN`. Os controles são habilitados quando o agente do computador
também estiver conectado.

O agente aceita somente movimento limitado do mouse, cliques, rolagem e um
pequeno conjunto de teclas. Ele não aceita comandos de terminal nem captura a
tela. Qualquer pessoa com o `PHONE_TOKEN` pode usar os controles; troque os
tokens no Render se forem expostos. Se trocar o `AGENT_TOKEN`, atualize também
o valor no computador e reinicie o agente.
