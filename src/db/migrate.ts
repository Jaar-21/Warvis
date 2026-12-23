import { client, ensureTables } from "./index";

ensureTables()
  .then(() => {
    console.log("Migrasi database WARVIS selesai.");
  })
  .catch((error: unknown) => {
    console.error("Migrasi database WARVIS gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
