import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("folders", "GET");
export const POST = apiHandler("folders", "POST");
export const DELETE = apiHandler("folders", "DELETE");
