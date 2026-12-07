import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { unauthorized } from "@/lib/http";
import { isValidCalendarDate } from "@/lib/time";
import { isWeightUnit, type WeightUnit } from "@/lib/units";
import { getWorkoutMuscleProgress } from "@/lib/workout-stats";

// GET /api/workouts/progress?days=7&date=YYYY-MM-DD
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

  const daysParam = req.nextUrl.searchParams.get("days");
  let days = 7;
  if (daysParam !== null) {
    if (!/^\d+$/.test(daysParam)) {
      return NextResponse.json(
        { error: "Invalid days parameter (expected integer 1–180)" },
        { status: 422 },
      );
    }
    const parsedDays = Number(daysParam);
    if (parsedDays < 1 || parsedDays > 180) {
      return NextResponse.json(
        { error: "Invalid days parameter (expected integer 1–180)" },
        { status: 422 },
      );
    }
    days = parsedDays;
  }

  const displayUnit: WeightUnit = isWeightUnit(user.weightUnit) ? user.weightUnit : "kg";
  const progress = await getWorkoutMuscleProgress(
    user.id,
    displayUnit,
    user.timezone,
    dateParam ?? undefined,
    days,
  );

  return NextResponse.json({ progress });
}
