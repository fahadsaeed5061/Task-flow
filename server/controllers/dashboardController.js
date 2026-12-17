import { effectiveTaskStatusSql } from "./taskController.js";

const dashboardTaskSelect = `
  SELECT t.id, t.title, t.start_date, t.deadline, t.deadline AS due_date,
         t.priority, ${effectiveTaskStatusSql} AS status,
         e.name AS employee_name
  FROM tasks t
  JOIN employees e ON e.id = t.assigned_employee_id
`;

export function dashboard(pool) {
  return async (req, res, next) => {
    try {
      const employeeFilter = req.user.role !== "admin";
      const taskWhere = employeeFilter ? " WHERE t.assigned_employee_id = ?" : "";
      const taskParams = employeeFilter ? [req.user.id] : [];

      let totalEmployees;
      if (!employeeFilter) {
        const [employeeCount] = await pool.query(
          "SELECT COUNT(*) AS count FROM employees WHERE role = 'employee' AND is_active = TRUE"
        );
        totalEmployees = Number(employeeCount[0].count);
      }
      const [taskStats] = await pool.execute(
        `SELECT COUNT(*) AS total,
          SUM(CASE WHEN (${effectiveTaskStatusSql}) = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN (${effectiveTaskStatusSql}) = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
          SUM(CASE WHEN (${effectiveTaskStatusSql}) = 'completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN (${effectiveTaskStatusSql}) = 'overdue' THEN 1 ELSE 0 END) AS overdue
         FROM tasks t${taskWhere}`,
        taskParams
      );
      const [recentTasks] = await pool.execute(
        `${dashboardTaskSelect}${taskWhere}
         ORDER BY t.created_at DESC LIMIT 6`,
        taskParams
      );
      const upcomingWhere = employeeFilter
        ? "WHERE t.assigned_employee_id = ? AND"
        : "WHERE";
      const [upcomingDeadlines] = await pool.execute(
        `${dashboardTaskSelect}
         ${upcomingWhere} COALESCE(t.status, 'pending') <> 'completed'
           AND t.deadline >= CURRENT_TIMESTAMP
         ORDER BY t.deadline ASC LIMIT 6`,
        taskParams
      );

      let employeeOverview = [];
      if (!employeeFilter) {
        const [rows] = await pool.execute(
          `SELECT e.id, e.name, e.email, COUNT(t.id) AS total,
            SUM(CASE WHEN t.id IS NOT NULL AND (${effectiveTaskStatusSql}) = 'pending' THEN 1 ELSE 0 END) AS pending,
            SUM(CASE WHEN t.id IS NOT NULL AND (${effectiveTaskStatusSql}) = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
            SUM(CASE WHEN t.id IS NOT NULL AND (${effectiveTaskStatusSql}) = 'completed' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN t.id IS NOT NULL AND (${effectiveTaskStatusSql}) = 'overdue' THEN 1 ELSE 0 END) AS overdue
           FROM employees e
           LEFT JOIN tasks t ON t.assigned_employee_id = e.id
           WHERE e.role = 'employee' AND e.is_active = TRUE
           GROUP BY e.id, e.name, e.email
           ORDER BY total DESC LIMIT 8`
        );
        employeeOverview = rows;
      }

      const stats = taskStats[0];
      res.json({
        cards: {
          ...(employeeFilter ? {} : { totalEmployees }),
          totalTasks: Number(stats.total || 0),
          pendingTasks: Number(stats.pending || 0),
          inProgressTasks: Number(stats.in_progress || 0),
          completedTasks: Number(stats.completed || 0),
          overdueTasks: Number(stats.overdue || 0),
        },
        recentTasks,
        upcomingDeadlines,
        employeeOverview,
      });
    } catch (error) {
      next(error);
    }
  };
}
