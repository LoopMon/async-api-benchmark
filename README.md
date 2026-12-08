# Benchmark de APIs

Implementação experimental do TCC para comparar APIs equivalentes em Python e Node.js sob cargas de I/O e CPU.

## Componentes

- `apps/python-api`: FastAPI, Uvicorn e asyncpg.
- `apps/node-api`: Fastify, TypeScript e pg.
- `database/migrations`: modelo relacional e futuras migrações.
- `contracts`: contrato HTTP compartilhado pelas duas implementações.
- `load-tests/k6`: cenários de carga e testes de fumaça.
- `results`: medições, aquecimentos, registros de recursos e protocolo do experimento.
- `copy-results`: cópias dos registros em formato texto para consulta.

## Massa de dados inicial

O gerador `database/seeds/001_deterministic_dataset.sql` produz sempre a mesma massa:

| Tabela | Registros |
|---|---:|
| `customers` | 20.000 |
| `products` | 10.000 |
| `orders` | 1.000.000 |
| `order_items` | 5.000.000 |

Para carregar ou recriar a massa do banco do benchmark:

```bash
docker compose --profile seed run --rm seed
```

Esse comando limpa somente as quatro tabelas experimentais antes de recriá-las. O volume pode ser reduzido para testes rápidos por meio das variáveis `DATASET_*` do arquivo `.env`.

## Versões de referência

- Python 3.14.10
- Node.js 24.22.3
- PostgreSQL 18.7
- k6 2.3.0

As imagens dos contêineres são a fonte de verdade para as versões usadas no experimento. Não é necessário instalar Python, PostgreSQL ou k6 diretamente no Windows.

## Primeira execução

```bash
cp .env.example .env
docker compose up --build -d
docker compose ps
```

Verifique as APIs:

```bash
curl -sS http://localhost:8000/health
curl -sS http://localhost:3000/health
```

Execute o teste de fumaça:

```bash
docker compose --profile test run --rm k6
```

## Cenário I/O-bound

As duas aplicações usam exatamente o mesmo arquivo SQL para atender:

```text
GET /api/v1/customers/{customerId}/order-summary?start=<timestamp>&end=<timestamp>
```

Exemplo:

```bash
curl -sS "http://localhost:8000/api/v1/customers/1/order-summary?start=2024-01-01T00%3A00%3A00Z&end=2027-01-01T00%3A00%3A00Z"
curl -sS "http://localhost:3000/api/v1/customers/1/order-summary?start=2024-01-01T00%3A00%3A00Z&end=2027-01-01T00%3A00%3A00Z"
```

Depois de carregar a massa e reconstruir as APIs, valide a equivalência:

```bash
docker compose up --build -d
docker compose --profile test run --rm k6-io-smoke
```

O primeiro perfil de carga usa 20 usuários virtuais: 30 segundos de subida, 2 minutos em regime estável e 15 segundos de descida. Execute uma API por vez para não dividir o limite de CPU entre os runtimes:

```bash
docker compose stop node-api
TARGET_URL=http://python-api:8000 \
  docker compose --profile test run --rm --no-deps k6-io-baseline

docker compose start node-api
docker compose stop python-api
TARGET_URL=http://node-api:3000 \
  docker compose --profile test run --rm --no-deps k6-io-baseline

docker compose start python-api
```

O protocolo e as cinco rodadas medidas por implementação estão em `results/PROTOCOL-IO.md` e `results/io-pair-*.json`. Os arquivos `io-warmup-*.json` são aquecimentos, não medições finais. O PostgreSQL operou próximo ao limite de CPU no perfil registrado: os resultados representam o sistema integrado API e banco, e não apenas o runtime.

## Cenario CPU-bound: Mandelbrot

As duas APIs implementam `GET /api/v1/benchmarks/mandelbrot`. O perfil inicial usa uma grade de 256 por 256 pontos, com ate 500 iteracoes por ponto. A regiao complexa e fixa em `[-2.0, 1.0]` no eixo real e `[-1.5, 1.5]` no eixo imaginario. A resposta retorna `size`, `max_iterations`, `interior_points` e `iteration_sum`, sem transferir a imagem inteira.

Os parametros podem ser ajustados para o piloto dentro dos limites documentados em `contracts/openapi.yaml`. Para comparar implementacoes, use a mesma entrada e confirme que os quatro campos da resposta coincidem.

Na coleta repetida foram usadas cinco medições por implementação, com um usuário virtual por dois minutos, aquecimento de 30 segundos e ordem alternada. Os resultados estão em `results/cpu-final-*.json`; os arquivos `cpu-warmup-*` correspondem aos aquecimentos e `cpu-pilot-*` ao piloto. Os registros de CPU e memória são amostras de `docker stats`, não medições contínuas. Os dados e as conclusões aplicam-se ao hardware, às versões e às cargas documentadas; não representam uma classificação geral das tecnologias.

Encerre o ambiente:

```bash
docker compose down
```

Use `docker compose down -v` somente quando quiser apagar também os dados locais do PostgreSQL.

