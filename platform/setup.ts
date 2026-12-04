// Runs before any other main-process module, so every app.getPath("userData")
// call sees the right folder: ~/Library/Application Support/Course Notes, or
// CN_DATA when a test points the app at a scratch folder.
import { app } from "electron";

app.setName("Course Notes");
if (process.env.CN_DATA) app.setPath("userData", process.env.CN_DATA);
