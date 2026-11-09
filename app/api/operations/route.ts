import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("operations", "GET");
export const POST = apiHandler("operations", "POST");
