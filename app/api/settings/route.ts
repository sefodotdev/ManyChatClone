import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("settings", "GET");
export const POST = apiHandler("settings", "POST");
