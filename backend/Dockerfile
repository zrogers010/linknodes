FROM python:3.12-slim

WORKDIR /app

RUN groupadd -r appuser && useradd -r -g appuser appuser

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py registry.json operators.json ccip_registry.json registry_testnet.json ccip_registry_testnet.json build_registry.py build_agents_catalog.py mcp_server.py market_hours.py streams_247.json agents_catalog.json ./
COPY feed_identity.py feed_health.py health_reader.py health_api.py health_budget.py health_pilot.py ./

RUN chown -R appuser:appuser /app

USER appuser

ENV PORT=8080

EXPOSE 8080

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080"]
