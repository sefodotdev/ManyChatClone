import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("automations", "GET");
export const POST = apiHandler("automations", "POST");
export const PATCH = apiHandler("automations", "PATCH");
export const DELETE = apiHandler("automations", "DELETE");
