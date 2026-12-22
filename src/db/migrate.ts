import { ensureTables } from "./index";

ensureTables()
  .then(() => {
    console.log("Migrasi database WARVIS selesai.");
  })
  .catch((error: unknown) => {
    console.error("Migrasi database WARVIS gagal:", error);
    process.exitCode = 1;
  });
