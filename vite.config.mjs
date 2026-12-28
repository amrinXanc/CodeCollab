import tailwind from "@tailwindcss/vite";
export default {
  plugins: [tailwind()],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.data/**",
        "**/grading.mjs",
        "**/rooms.mjs",
        "**/*.log",
      ],
    },
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/socket.io": { target: "http://127.0.0.1:3001", ws: true },
    },
  },
};
