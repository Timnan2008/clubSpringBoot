-- 恢复周一到周五的时段，并把周五 15:10–16:50 这段也放开（学生随时可约）。
-- 每天各自的时段放在 dayPeriods 里；周五保留午间 11:30–12:50，加上新的 15:10–16:50。
-- 周末仍然是 13:00–19:00。表格会按时间顺序合并成一条时间轴。
UPDATE club_booking_policy
SET revision = revision + 1,
    settings = '{"zone":"Asia/Shanghai","slotMinutes":20,"weeklyLimit":3,"dailyLimit":3,"bookingDays":[1,2,3,4,5,6,7],"studentOpenDays":[1,2,3,4,5,6,7],"studentOpen":"00:00","studentClose":"23:59:59","teacherDeadline":"19:00","periods":[{"start":"11:30","end":"12:50"},{"start":"16:30","end":"18:30"}],"fridayPeriods":[{"start":"11:30","end":"12:50"},{"start":"15:10","end":"16:50"}],"dayPeriods":{"1":[{"start":"11:30","end":"12:50"},{"start":"16:30","end":"18:30"}],"2":[{"start":"11:30","end":"12:50"},{"start":"16:30","end":"18:30"}],"3":[{"start":"11:30","end":"12:50"},{"start":"16:30","end":"18:30"}],"4":[{"start":"11:30","end":"12:50"},{"start":"16:30","end":"18:30"}],"5":[{"start":"11:30","end":"12:50"},{"start":"15:10","end":"16:50"}],"6":[{"start":"13:00","end":"19:00"}],"7":[{"start":"13:00","end":"19:00"}]},"rulesVersion":5}'
WHERE id = 1;
