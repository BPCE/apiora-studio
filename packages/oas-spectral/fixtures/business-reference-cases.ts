// Shared reference inputs only; the BPCE rules and golden diagnostics are unchanged.
import { readFileSync } from "node:fs";
import { parse, stringify } from "yaml";
const validYaml = readFileSync(
  new URL("./business-bpce/valid.yaml", import.meta.url),
  "utf8",
);
const completeNeeds = {
  apioraNeedsVersion: 1,
  whos: "Customer service agents",
  whats: [
    {
      what: "Read customer records",
      rows: [
        {
          how: "Read",
          inputs: "Identifier",
          outputs: "Record",
          goal: "Resolve request",
        },
      ],
    },
  ],
};
export const businessReferenceCases = {
  valid: validYaml,
  business: (() => {
    const spec = parse(validYaml);
    spec.info.title = "Customer API";
    spec.info.version = "invalid";
    spec.paths["/customers"].get.operationId = "";
    return stringify(spec);
  })(),
  security: (() => {
    const spec = parse(validYaml);
    spec.paths["/customers"].get.security = [
      { oauth2CustomerAccess: ["customerRecords:WRITE"] },
    ];
    return stringify(spec);
  })(),
  documentation: (() => {
    const spec = parse(validYaml);
    spec.info.description = "This API provides customer records.";
    delete spec.paths["/customers"].get.summary;
    delete spec.paths["/customers"].get.description;
    return stringify(spec);
  })(),
  "apiora-complete": (() => {
    const spec = parse(validYaml);
    spec["x-apiora-needs"] = completeNeeds;
    return stringify(spec);
  })(),
  "apiora-incomplete": (() => {
    const spec = parse(validYaml);
    // Same incomplete journey shape already covered by resolve-ruleset.spec.ts.
    spec["x-apiora-needs"] = structuredClone(completeNeeds);
    spec["x-apiora-needs"].whos = "";
    spec["x-apiora-needs"].whats[0].rows[0].inputs = "";
    return stringify(spec);
  })(),
};
