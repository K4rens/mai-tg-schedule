import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_KEY || "";

if (!supabaseUrl || !supabaseKey) {
  console.error("❌ Ошибка: SUPABASE_URL или SUPABASE_KEY не заданы в .env");
}

export const supabase = createClient(supabaseUrl, supabaseKey);
