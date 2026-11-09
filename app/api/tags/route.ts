import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("tags", "GET");
export const POST = apiHandler("tags", "POST");
export const DELETE = apiHandler("tags", "DELETE");
