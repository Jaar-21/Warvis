import { seedDatabase } from "./seed";

seedDatabase()
  .then((result) => {
    console.log(result.message);
  })
  .catch((error: unknown) => {
    console.error("Seed database WARVIS gagal:", error);
    process.exitCode = 1;
  });
