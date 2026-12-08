import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalSnapshot, canEnableAutoBackup } from "../../artifacts/business-os/src/lib/backup-sync";
test("JSONB key ordering does not create false conflicts",()=>{
  assert.equal(canonicalSnapshot({db:{a:1,b:[{y:2,x:1}]}}),canonicalSnapshot({db:{b:[{x:1,y:2}],a:1}}));
});
test("different workspaces cannot auto-enable over existing cloud data",()=>{
  assert.equal(canEnableAutoBackup({db:{sales:[1,2]}},{db:{sales:[2,1]}}),false);
  assert.equal(canEnableAutoBackup({db:{sales:[1]}},{db:{sales:[2]}}),false);
  assert.equal(canEnableAutoBackup({db:{sales:[1]}},null),true);
});
