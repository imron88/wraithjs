import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractOrgBaseName,
  generateBucketPermutations,
  extractSampleObjectNames,
} from "./bucket.js";

describe("bucket: permutation generator & sample parser", () => {
  it("extracts clean organization base name from various domains", () => {
    assert.equal(extractOrgBaseName("example.com"), "example");
    assert.equal(extractOrgBaseName("https://api.acme-corp.co.uk:8080/"), "acme-corp");
    assert.equal(extractOrgBaseName("tesla.com"), "tesla");
    assert.equal(extractOrgBaseName("target"), "target");
  });

  it("generates bounded permutations within configured limits", () => {
    const perms = generateBucketPermutations("acme.com", 20);
    assert.ok(perms.length <= 20, "Permutations must respect max cap");
    assert.ok(perms.includes("acme"), "Must include exact base name");
    assert.ok(perms.includes("acme-assets"), "Must include acme-assets");
    assert.ok(perms.includes("acme-backup"), "Must include acme-backup");
    assert.ok(perms.includes("assets-acme"), "Must include assets-acme");
  });

  it("extracts sample object names from S3/GCS ListBucketResult XML", () => {
    const s3Xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>company-assets</Name>
  <Prefix></Prefix>
  <Contents>
    <Key>database-backup.sql.gz</Key>
    <LastModified>2026-01-01T00:00:00.000Z</LastModified>
  </Contents>
  <Contents>
    <Key>employees.csv</Key>
    <LastModified>2026-01-02T00:00:00.000Z</LastModified>
  </Contents>
  <Contents>
    <Key>logo.png</Key>
    <LastModified>2026-01-03T00:00:00.000Z</LastModified>
  </Contents>
</ListBucketResult>`;

    const samples = extractSampleObjectNames(s3Xml, 2);
    assert.equal(samples.length, 2, "Must respect maxSamples limit");
    assert.equal(samples[0], "database-backup.sql.gz");
    assert.equal(samples[1], "employees.csv");
  });

  it("extracts sample object names from Azure EnumerationResults XML", () => {
    const azureXml = `<?xml version="1.0" encoding="utf-8"?>
<EnumerationResults ServiceEndpoint="https://account.blob.core.windows.net/">
  <Blobs>
    <Blob>
      <Name>secret-credentials.json</Name>
    </Blob>
    <Blob>
      <Name>client-data.xlsx</Name>
    </Blob>
  </Blobs>
</EnumerationResults>`;

    const samples = extractSampleObjectNames(azureXml);
    assert.equal(samples.length, 2);
    assert.equal(samples[0], "secret-credentials.json");
    assert.equal(samples[1], "client-data.xlsx");
  });
});
