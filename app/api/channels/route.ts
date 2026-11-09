import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("channels", "GET");
export const POST = apiHandler("channels", "POST");
export const DELETE = apiHandler("channels", "DELETE");
