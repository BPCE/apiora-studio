#!/usr/bin/env python3
"""Generate a large Petstore OpenAPI YAML (>10k lines) for import stress tests."""

from pathlib import Path
from typing import Optional
import argparse

OUT = Path(__file__).resolve().parent / "petstore-large-10k.yaml"


def main(output: Path = OUT, groups: int = 300, variants: int = 200) -> None:
    lines: list[str] = []

    def w(s: str = "") -> None:
        lines.append(s)

    w("openapi: 3.0.3")
    w("info:")
    w("  title: Swagger Petstore Large")
    w("  description: |")
    w("    Large Petstore OpenAPI contract generated for import stress testing.")
    w("    Based on the classic Swagger Petstore example, expanded to >10k lines.")
    w("  version: 1.0.0")
    w("  termsOfService: https://example.com/terms/")
    w("  contact:")
    w("    name: API Support")
    w("    email: support@example.com")
    w("    url: https://example.com/support")
    w("  license:")
    w("    name: Apache 2.0")
    w("    url: https://www.apache.org/licenses/LICENSE-2.0.html")
    w("servers:")
    w("  - url: https://petstore.example.com/v1")
    w("    description: Production")
    w("  - url: https://petstore-staging.example.com/v1")
    w("    description: Staging")
    w("tags:")
    w("  - name: pet")
    w("    description: Everything about your Pets")
    w("  - name: store")
    w("    description: Access to Petstore orders")
    w("  - name: user")
    w("    description: Operations about user")
    for i in range(1, 51):
        w(f"  - name: category-{i}")
        w(f"    description: Category group {i} operations for large-spec testing")

    w("paths:")

    core_paths = [
        ("/pet", "pet", ["post", "put"]),
        ("/pet/findByStatus", "pet", ["get"]),
        ("/pet/findByTags", "pet", ["get"]),
        ("/pet/{petId}", "pet", ["get", "post", "delete"]),
        ("/pet/{petId}/uploadImage", "pet", ["post"]),
        ("/store/inventory", "store", ["get"]),
        ("/store/order", "store", ["post"]),
        ("/store/order/{orderId}", "store", ["get", "delete"]),
        ("/user", "user", ["post"]),
        ("/user/createWithList", "user", ["post"]),
        ("/user/login", "user", ["get"]),
        ("/user/logout", "user", ["get"]),
        ("/user/{username}", "user", ["get", "put", "delete"]),
    ]

    def write_operation(path: str, tag: str, method: str, idx: Optional[int] = None) -> None:
        suffix = f" {idx}" if idx is not None else ""
        op_id = (
            f"{method}{path.replace('{', '').replace('}', '').replace('/', '_')}"
            f"{('_' + str(idx)) if idx is not None else ''}"
        )
        op_id = op_id.replace("__", "_").strip("_")
        w(f"    {method}:")
        w("      tags:")
        w(f"        - {tag}")
        w(f"      summary: {method.upper()} {path}{suffix}")
        w(f"      description: Operation for {path}{suffix}. Used for large YAML import testing.")
        w(f"      operationId: {op_id}")
        if any(p in path for p in ("{petId}", "{orderId}", "{username}", "{itemId}")):
            if "{petId}" in path:
                param = "petId"
            elif "{orderId}" in path:
                param = "orderId"
            elif "{username}" in path:
                param = "username"
            else:
                param = "itemId"
            schema = "integer" if param in ("petId", "orderId", "itemId") else "string"
            w("      parameters:")
            w(f"        - name: {param}")
            w("          in: path")
            w("          required: true")
            w(f"          description: Path parameter {param}")
            w("          schema:")
            w(f"            type: {schema}")
            if schema == "integer":
                w("            format: int64")
        if method in ("post", "put", "patch"):
            w("      requestBody:")
            w("        required: true")
            w("        description: Payload for this operation")
            w("        content:")
            w("          application/json:")
            w("            schema:")
            if "order" in path or path.startswith("/store"):
                w("              $ref: '#/components/schemas/Order'")
            elif "user" in path:
                w("              $ref: '#/components/schemas/User'")
            else:
                w("              $ref: '#/components/schemas/Pet'")
            w("          application/xml:")
            w("            schema:")
            w("              $ref: '#/components/schemas/Pet'")
        w("      responses:")
        w("        '200':")
        w("          description: Successful operation")
        w("          content:")
        w("            application/json:")
        w("              schema:")
        w("                $ref: '#/components/schemas/Pet'")
        w("            application/xml:")
        w("              schema:")
        w("                $ref: '#/components/schemas/Pet'")
        w("        '400':")
        w("          description: Invalid input")
        w("          content:")
        w("            application/json:")
        w("              schema:")
        w("                $ref: '#/components/schemas/ApiResponse'")
        w("        '404':")
        w("          description: Resource not found")
        w("          content:")
        w("            application/json:")
        w("              schema:")
        w("                $ref: '#/components/schemas/ApiResponse'")
        w("        '405':")
        w("          description: Validation exception")
        if tag == "pet" and method in ("post", "put", "delete"):
            w("      security:")
            w("        - petstore_auth:")
            w("            - write:pets")
            w("            - read:pets")

    for path, tag, methods in core_paths:
        w(f"  {path}:")
        for method in methods:
            write_operation(path, tag, method)

    # Expand with many generated endpoints to exceed 10k lines
    for i in range(1, groups + 1):
        path = f"/pets/batch-{i}/{{itemId}}"
        tag = f"category-{(i % 50) + 1}"
        w(f"  {path}:")
        for method in ("get", "put", "delete", "patch"):
            write_operation(path, tag, method, i)
        coll = f"/pets/batch-{i}"
        w(f"  {coll}:")
        for method in ("get", "post"):
            write_operation(coll, tag, method, i)

    w("components:")
    w("  securitySchemes:")
    w("    petstore_auth:")
    w("      type: oauth2")
    w("      flows:")
    w("        implicit:")
    w("          authorizationUrl: https://petstore.example.com/oauth/authorize")
    w("          scopes:")
    w("            write:pets: modify pets in your account")
    w("            read:pets: read your pets")
    w("    api_key:")
    w("      type: apiKey")
    w("      name: api_key")
    w("      in: header")
    w("  schemas:")
    w("    Category:")
    w("      type: object")
    w("      properties:")
    w("        id:")
    w("          type: integer")
    w("          format: int64")
    w("          example: 1")
    w("        name:")
    w("          type: string")
    w("          example: Dogs")
    w("      xml:")
    w("        name: category")
    w("    Tag:")
    w("      type: object")
    w("      properties:")
    w("        id:")
    w("          type: integer")
    w("          format: int64")
    w("        name:")
    w("          type: string")
    w("      xml:")
    w("        name: tag")
    w("    Pet:")
    w("      required:")
    w("        - name")
    w("        - photoUrls")
    w("      type: object")
    w("      properties:")
    w("        id:")
    w("          type: integer")
    w("          format: int64")
    w("          example: 10")
    w("        name:")
    w("          type: string")
    w("          example: doggie")
    w("        category:")
    w("          $ref: '#/components/schemas/Category'")
    w("        photoUrls:")
    w("          type: array")
    w("          xml:")
    w("            wrapped: true")
    w("          items:")
    w("            type: string")
    w("            xml:")
    w("              name: photoUrl")
    w("        tags:")
    w("          type: array")
    w("          xml:")
    w("            wrapped: true")
    w("          items:")
    w("            $ref: '#/components/schemas/Tag'")
    w("        status:")
    w("          type: string")
    w("          description: pet status in the store")
    w("          enum:")
    w("            - available")
    w("            - pending")
    w("            - sold")
    w("      xml:")
    w("        name: pet")
    w("    Order:")
    w("      type: object")
    w("      properties:")
    w("        id:")
    w("          type: integer")
    w("          format: int64")
    w("          example: 10")
    w("        petId:")
    w("          type: integer")
    w("          format: int64")
    w("          example: 198772")
    w("        quantity:")
    w("          type: integer")
    w("          format: int32")
    w("          example: 7")
    w("        shipDate:")
    w("          type: string")
    w("          format: date-time")
    w("        status:")
    w("          type: string")
    w("          description: Order Status")
    w("          example: approved")
    w("          enum:")
    w("            - placed")
    w("            - approved")
    w("            - delivered")
    w("        complete:")
    w("          type: boolean")
    w("      xml:")
    w("        name: order")
    w("    User:")
    w("      type: object")
    w("      properties:")
    w("        id:")
    w("          type: integer")
    w("          format: int64")
    w("          example: 10")
    w("        username:")
    w("          type: string")
    w("          example: theUser")
    w("        firstName:")
    w("          type: string")
    w("          example: John")
    w("        lastName:")
    w("          type: string")
    w("          example: James")
    w("        email:")
    w("          type: string")
    w("          example: john@email.com")
    w("        password:")
    w("          type: string")
    w("          example: '12345'")
    w("        phone:")
    w("          type: string")
    w("          example: '12345'")
    w("        userStatus:")
    w("          type: integer")
    w("          description: User Status")
    w("          format: int32")
    w("          example: 1")
    w("      xml:")
    w("        name: user")
    w("    ApiResponse:")
    w("      type: object")
    w("      properties:")
    w("        code:")
    w("          type: integer")
    w("          format: int32")
    w("        type:")
    w("          type: string")
    w("        message:")
    w("          type: string")
    w("      xml:")
    w("        name: '##default'")

    for i in range(1, variants + 1):
        w(f"    PetVariant{i}:")
        w("      type: object")
        w("      description: Variant schema for large contract testing")
        w("      properties:")
        w("        id:")
        w("          type: integer")
        w("          format: int64")
        w("        name:")
        w("          type: string")
        w(f"          example: variant-pet-{i}")
        w("        breed:")
        w("          type: string")
        w(f"          example: breed-{i}")
        w("        age:")
        w("          type: integer")
        w("          format: int32")
        w("        weight:")
        w("          type: number")
        w("          format: double")
        w("        vaccinated:")
        w("          type: boolean")
        w("        tags:")
        w("          type: array")
        w("          items:")
        w("            type: string")
        w("        metadata:")
        w("          type: object")
        w("          additionalProperties:")
        w("            type: string")
        w("        status:")
        w("          type: string")
        w("          enum:")
        w("            - available")
        w("            - pending")
        w("            - sold")
        w("            - archived")
        w("        category:")
        w("          $ref: '#/components/schemas/Category'")
        w("        parent:")
        w("          $ref: '#/components/schemas/Pet'")

    w("security:")
    w("  - api_key: []")
    w("  - petstore_auth:")
    w("      - write:pets")
    w("      - read:pets")

    text = "\n".join(lines) + "\n"
    output.write_text(text, encoding="utf-8")
    print(f"Wrote {output}")
    print(f"Lines: {text.count(chr(10))}")
    print(f"Size: {output.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUT)
    parser.add_argument("--groups", type=int, default=300)
    parser.add_argument("--variants", type=int, default=200)
    args = parser.parse_args()
    if args.groups < 0 or args.variants < 0:
        parser.error("--groups and --variants must be nonnegative")
    main(args.output, args.groups, args.variants)
