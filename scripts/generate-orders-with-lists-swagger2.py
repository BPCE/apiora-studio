#!/usr/bin/env python3
"""Generate a small Swagger 2.0 YAML with arrays, for modeling list tests."""

from pathlib import Path

OUT = Path(__file__).resolve().parent / "orders-with-lists-swagger2.yaml"

YAML = """\
swagger: "2.0"
info:
  title: Orders with lists
  description: Small Swagger 2 fixture to test array / list modeling (field arrays and list payloads).
  version: 1.0.0
host: orders.example.com
basePath: /v1
schemes:
  - https
consumes:
  - application/json
produces:
  - application/json

paths:
  /orders:
    get:
      tags: [orders]
      summary: List orders
      operationId: listOrders
      responses:
        "200":
          description: Array of orders
          schema:
            type: array
            items:
              $ref: "#/definitions/Order"
    post:
      tags: [orders]
      summary: Create an order
      operationId: createOrder
      parameters:
        - name: body
          in: body
          required: true
          schema:
            $ref: "#/definitions/Order"
      responses:
        "201":
          description: Created order
          schema:
            $ref: "#/definitions/Order"

  /orders/batch:
    post:
      tags: [orders]
      summary: Create several orders
      operationId: createOrdersBatch
      parameters:
        - name: body
          in: body
          required: true
          schema:
            type: array
            items:
              $ref: "#/definitions/Order"
      responses:
        "201":
          description: Created orders
          schema:
            type: array
            items:
              $ref: "#/definitions/Order"

  /orders/{orderId}:
    get:
      tags: [orders]
      summary: Get one order
      operationId: getOrder
      parameters:
        - name: orderId
          in: path
          required: true
          type: string
      responses:
        "200":
          description: Order
          schema:
            $ref: "#/definitions/Order"

definitions:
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
        x-nullable: true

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
          $ref: "#/definitions/Tag"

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
          $ref: "#/definitions/LineItem"
      customer:
        $ref: "#/definitions/Customer"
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
