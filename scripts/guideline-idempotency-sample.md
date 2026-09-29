# Idempotency

Use an **Idempotency-Key** header on mutating requests (`POST`, `PATCH`, `PUT`) so retries stay safe.

<br>

## Rules

1. Clients send a unique key per logical operation.
2. Servers store the first response for that key.
3. Replays return the **same status and body**.

- Prefer UUIDv4 keys
- Keep keys for at least **24 hours**
- Do not reuse a key across different payloads

## Example request

<pre>
POST /orders
Idempotency-Key: 8f2a-4c1b-9e01
Content-Type: application/json

{ "amount": 100, "currency": "EUR" }
</pre>

First call → <code>201 Created</code><br>
Retry with the same key → <code>200 OK</code> (same body)

## Decision flow

```mermaid
flowchart TD
  A[Incoming POST] --> B{Idempotency-Key present?}
  B -->|No| C[400 Bad Request]
  B -->|Yes| D{Key already seen?}
  D -->|No| E[Process and store response]
  D -->|Yes| F{Same payload?}
  F -->|Yes| G[Return stored response]
  F -->|No| H[409 Conflict]
```

## Status mapping

| HTTP | Meaning |
| --- | --- |
| 201 | First successful create |
| 200 | Idempotent replay |
| 409 | Same key, different body |

## HTML notes

<div>
  <p>Inline HTML is allowed when useful: <strong>strong</strong>, <em>emphasis</em>, and <a href="https://datatracker.ietf.org/doc/html/rfc7231" target="_blank">RFC links</a>.</p>
</div>
