import { apiHandler } from "@/lib/api-handler";
export const runtime = "nodejs";
export const GET = apiHandler("sequences", "GET");
export const POST = apiHandler("sequences", "POST");
export const DELETE = apiHandler("sequences", "DELETE");
