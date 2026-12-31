import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

export default defineConfig(({ command, isPreview }) => ({
  server: {
    host: "0.0.0.0",
    port: 8092,
    strictPort: true,
    cors: false,
  },
  preview: {
    host: "127.0.0.1",
    port: 8093,
    strictPort: true,
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    ...(command === "build" || isPreview
      ? [
          nitro({
            // On Vercel, leave the preset unset so Nitro writes .vercel/output.
            // Forcing node-server makes the host look for a missing dist folder.
            ...(process.env.NITRO_PRESET
              ? { preset: process.env.NITRO_PRESET }
              : process.env.VERCEL
                ? {}
                : { preset: "node-server" }),
          }),
        ]
      : []),
    viteReact(),
  ],
}));
