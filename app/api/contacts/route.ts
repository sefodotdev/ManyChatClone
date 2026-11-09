import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("contacts", "GET");
export const POST = apiHandler("contacts", "POST");
