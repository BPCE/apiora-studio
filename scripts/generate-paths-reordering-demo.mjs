// Generate synthetic resource families for manual Paths/Modeling reorder checks.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "..");
const requireFrontend = createRequire(`${root}/apps/frontend/package.json`);
const { stringify } = requireFrontend("yaml");
const { values } = parseArgs({
  options: {
    output: {
      type: "string",
      default: `${import.meta.dirname}/paths-reordering-demo.yaml`,
    },
    version: { type: "string", default: "3.0.3" },
    groups: { type: "string", default: "1" },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(`Usage: node scripts/generate-paths-reordering-demo.mjs [options]
  --output <file.yaml>    Output file (default: scripts/paths-reordering-demo.yaml)
  --version <version>     2.0, 3.0.3 or 3.1.0 (default: 3.0.3)
  --groups <count>        Copies of the five resource families (default: 1)

Each family has collection, item and search paths with deliberately nonstandard
method order. Reorder methods within a path, paths within a family, or whole
path groups between families. All data is synthetic; no service is called.`);
  process.exit(0);
}
const groups = Number(values.groups);
if (!Number.isSafeInteger(groups) || groups < 1)
  throw new Error("--groups must be a positive integer");
if (!["2.0", "3.0.3", "3.1.0"].includes(values.version))
  throw new Error("--version must be 2.0, 3.0.3 or 3.1.0");
const swagger = values.version === "2.0";
const ref = (name) => ({
  $ref: `${swagger ? "#/definitions/" : "#/components/schemas/"}${name}`,
});
const id = {
  type: "string",
  format: "uuid",
  description: "Stable resource identifier",
};
const text = (description) => ({ type: "string", description });
const model = (description, properties) => ({
  type: "object",
  description,
  required: ["id"],
  properties: { id, ...properties },
});
const schemas = {
  Pet: model("An animal available in the pet store", {
    name: text("Pet name"),
    status: {
      type: "string",
      description: "Availability",
      enum: ["available", "pending", "sold"],
    },
    category: ref("Category"),
    photoUrls: {
      type: "array",
      description: "Pet photos",
      items: { type: "string", format: "uri" },
    },
    tags: { type: "array", description: "Pet labels", items: ref("Tag") },
  }),
  Order: model("A pet store purchase order", {
    customer: ref("Customer"),
    pets: { type: "array", description: "Purchased pets", items: ref("Pet") },
    total: {
      type: "number",
      format: "double",
      description: "Order total",
      minimum: 0,
    },
    status: {
      type: "string",
      description: "Fulfilment status",
      enum: ["placed", "approved", "delivered"],
    },
  }),
  Customer: model("A customer of the store", {
    name: text("Customer name"),
    email: { type: "string", format: "email", description: "Contact email" },
    addresses: {
      type: "array",
      description: "Delivery addresses",
      items: ref("Address"),
    },
  }),
  Product: model("A non-animal shop product", {
    name: text("Product name"),
    price: {
      type: "number",
      format: "double",
      minimum: 0,
      description: "Unit price",
    },
    tags: { type: "array", description: "Product labels", items: ref("Tag") },
  }),
  Inventory: model("A stock entry for a product", {
    product: ref("Product"),
    quantity: { type: "integer", minimum: 0, description: "Available units" },
    warehouse: text("Warehouse code"),
  }),
  Category: model("Pet category", { name: text("Category name") }),
  Tag: model("A reusable label", { name: text("Label name") }),
  Address: model("Postal address", {
    street: text("Street address"),
    city: text("City"),
    postalCode: text("Postal code"),
  }),
  Error: {
    type: "object",
    description: "API error",
    properties: { code: text("Error code"), message: text("Error message") },
  },
};
const response = (description, schema) =>
  swagger
    ? { description, schema }
    : { description, content: { "application/json": { schema } } };
const families = [
  ["pets", "petId", "Pet"],
  ["orders", "orderId", "Order"],
  ["customers", "customerId", "Customer"],
  ["products", "productId", "Product"],
  ["store/inventory", "inventoryId", "Inventory"],
];
const tags = [];
const paths = {};
for (let group = 1; group <= groups; group++) {
  for (const [resource, parameterName, schemaName] of families) {
    const prefix = groups === 1 ? "" : `/shop-${group}`;
    const path = `${prefix}/${resource}`;
    const family = `${schemaName}${groups === 1 ? "" : ` shop ${group}`}`;
    tags.push({
      name: family,
      description: `${schemaName} resource family for reordering`,
    });
    const operation = (action, collection = false, write = false) => {
      const schema = collection
        ? { type: "array", items: ref(schemaName) }
        : ref(schemaName);
      const value = {
        tags: [family],
        summary: `${action} ${schemaName}${collection ? " collection" : ""}`,
        description: `${action} in the ${family} family. Preserve this description when moving the row.`,
        operationId: `${action.toLowerCase()}${schemaName}${group}${collection ? "Collection" : "Item"}`,
        responses: {
          200: response("Successful operation", schema),
          400: response("Invalid request", ref("Error")),
        },
        "x-demo-family": family,
      };
      if (write) {
        if (swagger)
          value.parameters = [
            {
              name: "body",
              in: "body",
              required: true,
              description: "Resource payload",
              schema: ref(schemaName),
            },
          ];
        else
          value.requestBody = {
            required: true,
            description: "Resource payload",
            content: { "application/json": { schema: ref(schemaName) } },
          };
      }
      return value;
    };
    const common = {
      parameters: [
        {
          $ref: swagger
            ? "#/parameters/Locale"
            : "#/components/parameters/Locale",
        },
      ],
      "x-demo-family": family,
    };
    // POST before GET makes native method reordering easy to see.
    paths[path] = {
      ...common,
      post: operation("Create", false, true),
      get: operation("List", true),
    };
    paths[`${path}/{${parameterName}}`] = {
      ...common,
      parameters: [
        ...common.parameters,
        {
          name: parameterName,
          in: "path",
          required: true,
          description: `${schemaName} identifier`,
          ...(swagger
            ? { type: "string", format: "uuid" }
            : { schema: { type: "string", format: "uuid" } }),
        },
      ],
      delete: {
        ...operation("Delete"),
        responses: { 204: { description: "Resource deleted" } },
      },
      get: operation("Read"),
      put: operation("Update", false, true),
    };
    paths[`${path}/search`] = { ...common, get: operation("Search", true) };
  }
}
const locale = {
  name: "locale",
  in: "query",
  required: false,
  description: "Response language",
  ...(swagger
    ? { type: "string", default: "en" }
    : { schema: { type: "string", default: "en" } }),
};
const securitySchemes = {
  demoKey: {
    type: "apiKey",
    in: "header",
    name: "X-Demo-Key",
    description: "Synthetic API key scheme; no credential is included",
  },
};
const document = {
  ...(swagger ? { swagger: "2.0" } : { openapi: values.version }),
  info: {
    title: "Pet Store and Resource Families — Drag and Drop Demo",
    version: "1.0.0",
    description:
      "Synthetic contract for testing method order within paths and grouped path movement within and between resource families.",
  },
  ...(swagger
    ? {
        host: "petstore.example.test",
        basePath: "/v1",
        schemes: ["https"],
        consumes: ["application/json"],
        produces: ["application/json"],
      }
    : {
        servers: [
          {
            url: "https://petstore.example.test/v1",
            description: "Synthetic example, not a live service",
          },
        ],
      }),
  tags,
  security: [{ demoKey: [] }],
  paths,
  ...(swagger
    ? {
        definitions: schemas,
        parameters: { Locale: locale },
        securityDefinitions: securitySchemes,
      }
    : {
        components: {
          schemas,
          parameters: { Locale: locale },
          securitySchemes,
        },
      }),
};
const output = resolve(values.output);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  "# Synthetic manual reordering fixture. No production data.\n" +
    stringify(document, { lineWidth: 0, aliasDuplicateObjects: false }),
);
console.log(
  `Wrote ${output}\nOAS ${values.version}: ${Object.keys(paths).length} paths, ${30 * groups} operations, ${tags.length} resource families, ${Object.keys(schemas).length} schemas.`,
);
