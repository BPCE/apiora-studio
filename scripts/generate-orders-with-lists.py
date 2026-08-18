#!/usr/bin/env python3
"""Generate a small OpenAPI YAML with arrays, for modeling list tests."""

from pathlib import Path

OUT = Path(__file__).resolve().parent / "orders-with-lists.yaml"

YAML = """\
openapi: 3.0.3
info:
  title: Orders with lists
  description: Small OpenAPI fixture to test array / list modeling (field arrays and list payloads).
  version: 1.0.0
servers:
  - url: https://orders.example.com/v1
    description: Local demo

paths:
  /orders:
    get:
      tags: [orders]
      summary: List orders
      operationId: listOrders
      responses:
        "200":
          description: Array of orders
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Order"
    post:
      tags: [orders]
      summary: Create an order
      operationId: createOrder
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/Order"
      responses:
        "201":
          description: Created order
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Order"

  /orders/batch:
    post:
      tags: [orders]
      summary: Create several orders
      operationId: createOrdersBatch
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: array
              items:
                $ref: "#/components/schemas/Order"
      responses:
        "201":
          description: Created orders
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Order"

  /orders/{orderId}:
    get:
      tags: [orders]
      summary: Get one order
      operationId: getOrder
      parameters:
        - name: orderId
          in: path
          required: true
          schema:
            type: string
      responses:
        "200":
          description: Order
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Order"

components:
  schemas:
    Tag:
      type: object
      required: [name]
      properties:
        id:
          type: integer
          format: int64
        name:
          type: string
          example: urgent

    LineItem:
      type: object
      required: [sku, quantity]
      properties:
        sku:
          type: string
          example: SKU-100
        label:
          type: string
        quantity:
          type: integer
          format: int32
          minimum: 1
        tags:
          type: array
          items:
            $ref: "#/components/schemas/Tag"

    Customer:
      type: object
      required: [email]
      properties:
        email:
          type: string
          format: email
        labels:
          type: array
          items:
            type: string
          example:
            - vip
            - retail

    Order:
      type: object
      required: [id, items]
      properties:
        id:
          type: string
          example: ord-1
        notes:
          type: array
          items:
            type: string
        items:
          type: array
          items:
            $ref: "#/components/schemas/LineItem"
        customer:
          $ref: "#/components/schemas/Customer"
        extraCharges:
          type: array
          items:
            type: object
            required: [code, amount]
            properties:
              code:
                type: string
                example: shipping
              amount:
                type: number
                format: double
              reasons:
                type: array
                items:
                  type: string
        status:
          type: string
          enum: [draft, placed, shipped]
"""


def main() -> None:
    OUT.write_text(YAML, encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
