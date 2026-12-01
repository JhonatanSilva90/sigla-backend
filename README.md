# SIGLA Backend

Backend do **Sistema Integrado de Gestão de Licenças Ambientais (SIGLA)**. A API é responsável pela autenticação e pelo gerenciamento de usuários do sistema.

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

O segredo usado na assinatura dos JWT possui um valor padrão durante o desenvolvimento. Em produção, configure `JWT_SECRET` com um valor longo, aleatório e diferente em cada ambiente.

## Estrutura principal

```text
src/
├── config/             Configuração de Prisma e ambiente
├── controllers/        Controladores compartilhados
├── middlewares/        Autenticação e autorização por perfil
├── modules/
│   ├── auth/           Rotas de autenticação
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

## Banco de dados

O schema está em `prisma/schema.prisma`. O modelo `User` inclui dados cadastrais, perfil, situação ativa e campos de auditoria.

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

Ainda não implementado:

- Licenças, protocolos, tramitações e pareceres
- Upload e gerenciamento de documentos
- Validação completa dos payloads
- Autorização por perfil para os demais módulos de negócio
- Testes automatizados
- Auditoria e logs estruturados
- Refresh token e revogação de sessão

## Integração com o frontend

O frontend utiliza por padrão a API em `http://localhost:3333`. Após iniciar o backend, o frontend pode consumir as rotas acima por meio de `src/services/api.ts`.
