import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("templates", "GET");
export const POST = apiHandler("templates", "POST");
