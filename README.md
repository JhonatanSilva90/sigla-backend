# SIGLA Backend

Backend do **Sistema Integrado de Gestão de Licenças Ambientais (SIGLA)**. A API é responsável pela autenticação, pelo gerenciamento de usuários e pelo primeiro fluxo persistido de protocolos de licença.

## Tecnologias

- Node.js
- TypeScript
- Express 5
- Prisma 6
- PostgreSQL
- JSON Web Token
- bcryptjs

## Executando o projeto

### Pré-requisitos

- Node.js
- npm
- PostgreSQL

### Instalação

```bash
npm install
```

Configure o banco de dados em um arquivo `.env` na raiz do backend:

```env
DATABASE_URL="postgresql://usuario:senha@localhost:5432/sigla"
```

Substitua `usuario`, `senha` e `sigla` pelos dados da sua instância PostgreSQL.

Depois, gere o cliente Prisma e aplique as migrations:

```bash
npx prisma generate
npx prisma migrate deploy
```

Em ambiente de desenvolvimento, você também pode criar uma migration baseada no schema:

```bash
npx prisma migrate dev
```

### Desenvolvimento

```bash
npm run dev
```

A API inicia por padrão em `http://localhost:3333`.

### Build e produção

```bash
npm run build
npm start
```

O build gera os arquivos JavaScript em `dist/`.

## Testes

Os testes ficam próximos ao código que validam:

```bash
npm test
npm run test:coverage
```

Use `npm run test:watch` during development to keep tests running as files change.
Unit tests are colocated with the implementation in `src/`.

## Configuração

| Variável       | Descrição                       | Obrigatória |
| -------------- | ------------------------------- | ----------- |
| `DATABASE_URL` | URL de conexão com PostgreSQL   | Sim         |
| `PORT`         | Porta HTTP da aplicação         | Não; padrão `3333` |
| `UPLOADS_DIR`  | Diretório privado para anexos   | Não; padrão `uploads/licenses` |

O segredo usado na assinatura dos JWT possui um valor padrão durante o desenvolvimento. Em produção, configure `JWT_SECRET` com um valor longo, aleatório e diferente em cada ambiente.

## Estrutura principal

```text
src/
├── config/             Configuração de Prisma e ambiente
├── controllers/        Controladores compartilhados
├── middlewares/        Autenticação e autorização por perfil
├── modules/
│   ├── auth/           Rotas de autenticação
│   ├── license/        Protocolos e anexos de licenças
│   └── user/           CRUD e regras de usuário
├── prisma/             Cliente Prisma
├── routes/             Registro das rotas da API
├── services/           Serviços compartilhados
├── shared/             Recursos compartilhados
├── utils/              Funções de JWT e senha
├── app.ts              Configuração da aplicação Express
└── server.ts           Inicialização do servidor HTTP

prisma/
├── schema.prisma       Modelos e enumerações
└── migrations/         Histórico de migrations
```

## Perfis de usuário

Os perfis disponíveis no banco são definidos pelo enum `UserRole`:

- `SECRETARY` — Secretário
- `COORDINATOR` — Coordenador
- `ANALYST` — Analista
- `ADMINISTRATIVE` — Administrativo
- `TECHNICAL_RESPONSIBLE` — Responsável Técnico

## Rotas da API

### Health check

```http
GET /health
```

Resposta:

```json
{
  "status": "ok"
}
```

### Autenticação

```http
POST /auth/login
POST /users/login
GET /auth/me
```

`POST /auth/login` e `POST /users/login` recebem:

```json
{
  "email": "usuario@email.com",
  "password": "senha"
}
```

A resposta contém o token JWT e os dados públicos do usuário.

`GET /auth/me` exige o cabeçalho:

```http
Authorization: Bearer <token>
```

### Usuários

Todas as rotas de usuários, exceto login, exigem autenticação por Bearer token.

| Método | Rota        | Descrição                  |
| ------ | ----------- | -------------------------- |
| POST   | `/users`     | Criar usuário               |
| GET    | `/users`     | Listar usuários             |
| GET    | `/users/:id` | Buscar usuário por ID       |
| PUT    | `/users/:id` | Atualizar usuário           |
| DELETE | `/users/:id` | Excluir usuário             |

Permissões aplicadas no backend:

| Perfil | Listar/consultar | Criar | Editar/excluir |
| ------ | ---------------- | ----- | -------------- |
| `SECRETARY` | Sim | `ANALYST`, `ADMINISTRATIVE`, `TECHNICAL_RESPONSIBLE` | Não |
| `COORDINATOR` | Sim | `ANALYST`, `ADMINISTRATIVE`, `TECHNICAL_RESPONSIBLE` | Não |
| `ANALYST` | Sim | Não | Não |
| `ADMINISTRATIVE` | Sim | Qualquer perfil | Sim |
| `TECHNICAL_RESPONSIBLE` | Não | Não | Não |

Criação e operações protegidas enviam o token no cabeçalho `Authorization: Bearer <token>`. O cadastro exige nome, e-mail e senha; a senha é armazenada com hash.

Exemplo de criação:

```json
{
  "name": "Nome do usuário",
  "email": "usuario@email.com",
  "password": "senha",
  "role": "ANALYST",
  "cpf": "000.000.000-00",
  "formacao": "Engenharia Ambiental",
  "numeroRegistro": "000000",
  "dataValidadeCadastro": "2026-12-31",
  "active": true
}
```

Os campos `cpf`, `formacao`, `numeroRegistro` e `dataValidadeCadastro` são opcionais.

### Protocolos de licença

As rotas abaixo exigem `Authorization: Bearer <token>`. O backend define o proprietário pelo token; não aceita um proprietário enviado pelo cliente.

| Método | Rota | Descrição |
| ------ | ---- | --------- |
| POST | `/licenses` | Criar protocolo (`TECHNICAL_RESPONSIBLE`) |
| GET | `/licenses?archived=false` | Listar licenças visíveis ao perfil autenticado |
| GET | `/licenses/:id` | Consultar licença visível ao perfil autenticado |
| GET | `/licenses/:id/documents/:documentId` | Baixar anexo de licença visível ao perfil autenticado |
| PATCH | `/licenses/:id` | Atualizar dados permitidos do protocolo ou da licença |
| POST | `/licenses/:id/tramitations` | Registrar tramitação administrativa sem alterar o status (`COORDINATOR`) |
| POST | `/licenses/:id/archive` | Arquivar reversivelmente uma licença própria ou administrada |
| POST | `/licenses/:id/restore` | Restaurar uma licença arquivada própria ou administrada |
| GET | `/licenses/mine` | Listar os protocolos do usuário autenticado (`TECHNICAL_RESPONSIBLE`) |
| GET | `/licenses/mine/:id` | Consultar um protocolo próprio (`TECHNICAL_RESPONSIBLE`) |
| POST | `/licenses/mine/:id/required-documents` | Enviar documentos complementares após notificação (`TECHNICAL_RESPONSIBLE`) |
| GET | `/licenses/mine/:id/documents/:documentId` | Baixar um anexo próprio (`TECHNICAL_RESPONSIBLE`) |
| GET | `/licenses/mine/:id/issuance/document` | Baixar a licença emitida do próprio protocolo (`TECHNICAL_RESPONSIBLE`) |
| GET | `/licenses/queue` | Listar protocolos aguardando triagem (`COORDINATOR`) |
| GET | `/licenses/queue/:id` | Consultar protocolo disponível na fila (`COORDINATOR`) |
| PATCH | `/licenses/queue/:id/assignment` | Atribuir analista ativo e iniciar análise (`COORDINATOR`) |
| GET | `/licenses/queue/:id/documents/:documentId` | Baixar anexo de protocolo disponível na fila (`COORDINATOR`) |
| GET | `/licenses/issuance-queue` | Listar processos com vistoria aprovada aguardando emissão (`COORDINATOR`) |
| GET | `/licenses/issuance-queue/:id` | Consultar processo disponível para emissão (`COORDINATOR`) |
| POST | `/licenses/issuance-queue/:id/issuance` | Gerar o PDF e emitir a licença (`COORDINATOR`) |
| GET | `/licenses/issuance-queue/:id/documents/:documentId` | Baixar anexo de processo aguardando emissão (`COORDINATOR`) |
| GET | `/licenses/assigned` | Listar protocolos atribuídos ao usuário autenticado (`ANALYST`) |
| GET | `/licenses/assigned/:id` | Consultar protocolo atribuído ao usuário autenticado (`ANALYST`) |
| POST | `/licenses/assigned/:id/opinions` | Registrar parecer técnico no protocolo atribuído (`ANALYST`) |
| POST | `/licenses/assigned/:id/inspections` | Registrar o resultado da vistoria (`ANALYST`) |
| GET | `/licenses/assigned/:id/documents/:documentId` | Baixar anexo de protocolo atribuído (`ANALYST`) |

A fila do Coordenador inclui apenas protocolos com status `PROTOCOLADO`. A consulta de detalhes e os downloads usam o mesmo critério, além de exigir o perfil `COORDINATOR`.
As rotas gerais de licença limitam a listagem e consulta ao proprietário técnico, ao analista atribuído, ou aos perfis de Coordenação e Secretaria. O parâmetro `archived=true` retorna apenas processos arquivados; por padrão, listas e filas contêm apenas processos ativos.
`PATCH /licenses/:id` não altera o status nem o número do processo. O Responsável Técnico pode editar os dados do próprio protocolo enquanto estiver em `PROTOCOLADO`; o Coordenador pode corrigir os dados administrativos e a validade de uma licença emitida. Quando dados impressos mudam, o PDF é regenerado para manter documento e registro consistentes.
O arquivamento preserva anexos e histórico e registra a ação como tramitação. A restauração é reversível; nenhum endpoint geral remove permanentemente a licença. Tramitações administrativas também são adicionadas ao histórico com status anterior e novo iguais, preservando o fluxo automático de análise, vistoria e emissão.
`PATCH /licenses/queue/:id/assignment` recebe `{ "analystId": "<id>" }`, valida que o usuário selecionado é um analista ativo e, de forma atômica, grava a atribuição e altera o status para `EM_ANDAMENTO`. O protocolo deixa de aparecer na fila após a operação.
As rotas `/licenses/assigned` usam o ID do usuário autenticado pelo JWT e restringem listagem, detalhes e downloads aos protocolos atribuídos a esse analista.
`POST /licenses/assigned/:id/opinions` recebe `requesterName`, `opinionDate` (`YYYY-MM-DD`), `conclusion` (`FAVORABLE`, `UNFAVORABLE` ou `CONDITIONAL`), `justification` e `observations`. A API deriva o analista do JWT, exige que o protocolo esteja atribuído a ele e em `EM_ANDAMENTO`, e grava o parecer, a tramitação e o próximo status na mesma transação: conclusão favorável segue para `VISTORIA`; condicionada ou desfavorável gera `NOTIFICACAO_PENDENCIAS`.
`POST /licenses/mine/:id/required-documents` recebe `multipart/form-data` com `metadata.documents` e arquivos `documents`. Só o responsável técnico proprietário pode responder a um protocolo em `NOTIFICACAO_PENDENCIAS`; os anexos, a tramitação e o retorno a `EM_ANDAMENTO` são persistidos juntos.
`POST /licenses/assigned/:id/inspections` recebe `inspectionDate` (`YYYY-MM-DD`), `approved` e `observations`. A vistoria aprovada fica registrada aguardando emissão da licença; a reprovada cria tramitação e move o processo para `NOTIFICACAO_PENDENCIAS`.
`POST /licenses/issuance-queue/:id/issuance` recebe `dataEmissao` e `validade` (`YYYY-MM-DD`), com validade posterior à emissão. A API gera o número de controle e um PDF com os dados do protocolo, sem assinatura digital. Os metadados, a tramitação e a transição para `LICENCIADA` são persistidos em uma única transação. Só processos com vistoria aprovada podem ser emitidos; o arquivo fica no diretório privado `UPLOADS_DIR` e pode ser baixado pelo responsável técnico proprietário.

`POST /licenses` usa `multipart/form-data`: o campo `metadata` contém um JSON com `activityId`, `activityName`, `licenseType`, `protocolDate` (`YYYY-MM-DD`), `description` e `documents` (metadados `categoryId`/`name` na mesma ordem dos arquivos). Cada anexo é enviado em um campo `documents`.

O número do processo é gerado pela API no formato `SIGLA-ANO-código`. São aceitos arquivos PDF, Office, imagens JPG/PNG e TXT, até 10 MB cada e 20 arquivos por protocolo. Os arquivos ficam em `UPLOADS_DIR`, fora do conteúdo estático; o PostgreSQL guarda somente seus metadados e a chave de armazenamento. Em produção, esse diretório precisa ser persistente e protegido; armazenamento de objetos poderá substituir o disco local.

## Banco de dados

O schema está em `prisma/schema.prisma`. Além do modelo `User`, `License` guarda os dados iniciais do protocolo, o responsável técnico, o analista atribuído e os dados de arquivamento; `LicenseDocument` guarda os metadados dos anexos; `TechnicalOpinion` e `LicenseTramitation` persistem pareceres e o histórico de tramitações; `LicenseIssuance` registra os dados e o arquivo da licença emitida.

Comandos úteis:

```bash
npx prisma studio
npx prisma generate
npx prisma migrate status
```

O Prisma Studio abre uma interface visual para consultar e editar os dados locais.

## Estado atual

Já implementado:

- Health check
- Conexão com PostgreSQL via Prisma
- Cadastro e consulta de usuários
- Atualização e exclusão de usuários
- Login com validação de e-mail e senha
- Senhas armazenadas com hash
- JWT com validade de 24 horas
- Middleware de autenticação Bearer
- Autorização por perfil no CRUD de usuários
- Criação de protocolo de licença com número gerado no backend
- Listagem e consulta de protocolos limitadas ao responsável técnico proprietário
- Fila de triagem do Coordenador para protocolos ainda `PROTOCOLADO`
- Atribuição de analista ativo e transição para `EM_ANDAMENTO`
- Fila do Analista limitada aos protocolos atribuídos ao usuário autenticado
- Transições automáticas após parecer, envio de documentos complementares e resultado de vistoria
- Emissão persistida da licença, com PDF gerado, validade e acesso restrito ao responsável técnico
- Upload e download protegido de anexos em armazenamento local
- Listagem geral de licenças com escopo por perfil e filtro de arquivadas
- Edição integrada à API, com status controlado pelo fluxo automático
- Tramitações administrativas persistidas sem mudança manual de status
- Arquivamento reversível com histórico, preservando licenças e anexos

Ainda não implementado:
- Validação completa dos payloads
- Autorização por perfil para os demais módulos de negócio
- Auditoria e logs estruturados
- Refresh token e revogação de sessão

O parecer técnico, as transições de status e a tramitação correspondente são persistidos juntos. Tramitações administrativas não alteram status; vistoria e emissão permanecem como ações que avançam o fluxo.

## Integração com o frontend

O frontend utiliza por padrão a API em `http://localhost:3333`. Após iniciar o backend, o frontend pode consumir as rotas acima por meio de `src/services/api.ts`.
