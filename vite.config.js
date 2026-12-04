import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const supabasePublicKey = env.VITE_SUPABASE_ANON_KEY
    || env.SUPABASE_ANON_KEY
    || env.SUPABASE_PUBLISHABLE_KEY;

  return {
    plugins: [react()],
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl || ""),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(supabasePublicKey || ""),
    },
  };
});
