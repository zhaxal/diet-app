import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { unauthorized } from "@/lib/http";
import { isValidCalendarDate } from "@/lib/time";
import { isWeightUnit, type WeightUnit } from "@/lib/units";
import { getWorkoutMuscleProgress } from "@/lib/workout-stats";

// GET /api/workouts/progress?date=YYYY-MM-DD
export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return unauthorized();

  const dateParam = req.nextUrl.searchParams.get("date");
  if (dateParam !== null && !isValidCalendarDate(dateParam)) {
    return NextResponse.json(
      { error: "Invalid date format (expected YYYY-MM-DD)" },
      { status: 422 },
    );
  }

  const displayUnit: WeightUnit = isWeightUnit(user.weightUnit) ? user.weightUnit : "kg";
  const progress = await getWorkoutMuscleProgress(
    user.id,
    displayUnit,
    user.timezone,
    dateParam ?? undefined,
  );

  return NextResponse.json({ progress });
}
