# Payment Service

Mikroserwis odpowiedzialny za obsługę płatności w systemie windykacyjnym Kruk S.A.

## Architektura

```
payment-service/
├── src/
│   ├── controllers/     # Obsługa HTTP requests
│   ├── services/        # Logika biznesowa
│   ├── events/          # Publikacja eventów RabbitMQ
│   ├── models/          # Typy i interfejsy
│   ├── routes/          # Definicje endpointów
│   └── index.ts         # Entry point
├── tests/               # Testy jednostkowe
└── package.json
```

## Endpointy API

| Metoda | Endpoint | Opis |
|--------|----------|------|
| GET | `/api/payments` | Lista płatności z opcjonalnymi filtrami |
| GET | `/api/payments/:id` | Szczegóły płatności |
| POST | `/api/payments` | Utworzenie nowej płatności |
| PATCH | `/api/payments/:id/status` | Aktualizacja statusu płatności |

### Parametry filtrowania (GET /api/payments)

- `caseId` - ID sprawy
- `debtorId` - ID dłużnika
- `status` - Status płatności (PENDING, PROCESSING, COMPLETED, FAILED, CANCELLED)
- `fromDate` - Data od (ISO 8601)
- `toDate` - Data do (ISO 8601)

### Przykład utworzenia płatności

```json
POST /api/payments
{
  "caseId": "CASE-2024-001",
  "debtorId": "DBT-12345",
  "amount": 1500.00,
  "currency": "PLN",
  "method": "BANK_TRANSFER",
  "description": "Rata 1/12"
}
```

## Eventy RabbitMQ

Serwis publikuje eventy do exchange `payment.events` (topic):

| Event | Routing Key | Opis |
|-------|-------------|------|
| PaymentCreated | `payment.created` | Nowa płatność utworzona |
| PaymentProcessed | `payment.processed` | Płatność w trakcie przetwarzania |
| PaymentCompleted | `payment.completed` | Płatność zakończona sukcesem |
| PaymentFailed | `payment.failed` | Płatność nieudana |

### Struktura eventu

```json
{
  "type": "payment.created",
  "timestamp": "2024-02-15T10:30:00Z",
  "payload": {
    "id": "PAY-001",
    "caseId": "CASE-2024-001",
    "debtorId": "DBT-12345",
    "amount": 1500.00,
    "status": "PENDING"
  },
  "metadata": {
    "correlationId": "PAY-001",
    "source": "payment-service"
  }
}
```

## Uruchomienie

### Wymagania
- Node.js 18+
- RabbitMQ (lub docker-compose z infrastructure/)

### Development

```bash
npm install
npm run dev
```

### Produkcja

```bash
npm run build
npm start
```

### Testy

```bash
npm test
```

## Zmienne środowiskowe

| Zmienna | Domyślna wartość | Opis |
|---------|------------------|------|
| `PORT` | 3001 | Port serwera HTTP |
| `RABBITMQ_URL` | amqp://localhost:5672 | URL do RabbitMQ |

## Integracje

- **Kong API Gateway** - routing `/api/payments` -> `payment-service:3001`
- **RabbitMQ** - publikacja eventów do konsumpcji przez inne serwisy
- **doc-service** - nasłuchuje na `payment.created` aby generować dokumenty
- **notif-service** - nasłuchuje na wszystkie eventy aby wysyłać powiadomienia
