# Protocolo de coleta I/O-bound

Versao 1.0 — protocolo piloto para repetir e avaliar antes da coleta final.

## Condicoes fixas

- Dataset confirmado: 20.000 clientes, 10.000 produtos, 1.000.000 pedidos e 5.000.000 itens.
- PostgreSQL 18.7; k6 2.3.0.
- Uma API ativa por vez, com limite de 1 CPU e 512 MB.
- Pool PostgreSQL de ate 10 conexoes em cada API.
- Carga k6: 20 VUs, 30 s de subida, 2 min estaveis e 15 s de descida.
- Cenario usa identificadores de cliente variaveis, com URL agrupada pelo tag `name=customer-order-summary`.
- Limiares de validade: checks > 99%, falhas HTTP < 1% e p95 < 1.000 ms.

## Aquecimento e repeticoes

1. Confirmar que PostgreSQL e as duas APIs estao saudaveis.
2. Executar uma rodada completa de aquecimento para Python e outra para Node.js. Descartar essas duas rodadas da analise.
3. Fazer cinco pares de rodadas medidas, alternando qual runtime vem primeiro:

| Par | Primeira execucao | Segunda execucao |
|---|---|---|
| 1 | Python | Node.js |
| 2 | Node.js | Python |
| 3 | Python | Node.js |
| 4 | Node.js | Python |
| 5 | Python | Node.js |

Isso produz cinco observacoes validas por runtime. Antes de cada medicao, parar o outro runtime e aguardar ate que ele deixe de aparecer como ativo em `docker stats`. Nao executar outras cargas pesadas durante a coleta.

## Identificacao e arquivos

Nomear cada arquivo com runtime, tipo e numero do par, por exemplo:

- `io-warmup-python.json`
- `io-pair-01-python.json`
- `io-pair-01-node.json`

O JSON do k6 deve ser preservado junto deste protocolo. Registrar tambem data/hora, ordem, status dos containers, CPU e memoria maxima/observada durante a janela estavel, qualquer atividade concorrente e ocorrencias fora do normal. Nao misturar a rodada de aquecimento com as cinco observacoes medidas.

Em um segundo terminal do Git Bash, iniciar a amostragem de recursos antes das rodadas e interrompe-la com Ctrl+C depois da ultima. O arquivo registra uma amostra a cada cinco segundos:

```bash
while true; do
  date -Iseconds >> results/io-docker-stats.log
  docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.MemPerc}}' \
    tcc-benchmark-python-api-1 tcc-benchmark-node-api-1 tcc-benchmark-postgres-1 \
    >> results/io-docker-stats.log
  sleep 5
done
```

## Metricas a consolidar

- `http_reqs`: total de requisicoes e vazao reportada pelo k6.
- `http_req_duration`: media, mediana, p90, p95 e p99.
- `http_req_failed`: proporcao de requisicoes com falha.
- `checks`: proporcao de verificacoes aprovadas.
- `docker stats`: uso de CPU e memoria do container da API e do PostgreSQL.

Apresentar as cinco observacoes por runtime e resumir mediana e intervalo interquartil. Com apenas cinco repeticoes, manter os valores individuais visiveis e evitar tratar uma pequena diferenca como conclusiva.

## Execucao no Git Bash

Executar da raiz `benchmark/`. O script salva automaticamente um JSON por rodada em `results/`, usando o `RUN_ID`. Os arquivos nao devem ser sobrescritos.

```bash
mkdir -p results

run_io() {
  local runtime="$1"
  local run_id="$2"
  local target
  local other
  local service="${runtime}-api"

  if [[ "$runtime" == "python" ]]; then
    target="http://python-api:8000"
    other="node-api"
  else
    target="http://node-api:3000"
    other="python-api"
  fi

  docker compose stop "$other"
  docker compose start "$service"
  docker compose ps "$service" postgres

  docker compose --profile test run --rm --no-deps \
    -e TARGET_URL="$target" -e RUN_ID="$run_id" k6-io-baseline

  docker compose start "$other"
}

# Aquecimento (nao incluir na analise)
run_io python io-warmup-python
run_io node io-warmup-node

# Cinco pares com ordem alternada
run_io python io-pair-01-python
run_io node   io-pair-01-node
run_io node   io-pair-02-node
run_io python io-pair-02-python
run_io python io-pair-03-python
run_io node   io-pair-03-node
run_io node   io-pair-04-node
run_io python io-pair-04-python
run_io python io-pair-05-python
run_io node   io-pair-05-node
```

Depois de cada execucao, conferir se o arquivo correspondente apareceu em `results/`. Nao apagar os arquivos brutos apos consolidar os numeros.

