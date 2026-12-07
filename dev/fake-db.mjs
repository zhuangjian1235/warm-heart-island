// 只用于本地演练的凭据无关假数据库：复刻真实适配器用到的语义，让 functions/routes.mjs 原样跑。
//   from(t).select(cols).eq(k,v).order(col,{ascending}).limit(n)      -> {data,error}
//   from(t).insert(row).select(cols)                                  -> {data,error}
//   from(t).insertIfAbsent(row,{onConflict:'a,b'}).select(cols)        -> 冲突时 {data:[],error:null}
//   from(t).update(patch).eq(...).select(cols)                         -> 谓词不匹配时 {data:[]}
// 构建器可链式、可 await。不要打进 Function 包。
export function createFakeDb(options = {}) {
  const control = {
    writes: [],          // 每一次写入尝试都记在这里，用于断言「不重放」
    reads: 0,
    nextWrite: null,     // 'reject' 明确被拒（未提交）| 'drop' 已提交但响应丢失 | 'throw' 传输异常
                         // | 'race' 唯一索引冲突（配合 raceRow 模拟并发下别人先插了一行）
    raceRow: null,
    nextWriteTable: null,
    ...options,
  };
  // 每张表由数据库自己填的列（schema.sql 里的 default）。
  const DEFAULTS = {
    stars: () => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'live' }),
    notes: () => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'live' }),
    jy_config: () => ({ updated_at: new Date().toISOString() }),
  };
  const tables = new Map();
  const list = (table) => {
    if (!tables.has(table)) tables.set(table, []);
    return tables.get(table);
  };
  const pick = (row, columns) => columns === '*'
    ? { ...row }
    : Object.fromEntries(String(columns).split(',').map((key) => [key.trim(), row[key.trim()]]));

  const takeWriteMode = (table) => {
    const scoped = control.nextWriteTable === null || control.nextWriteTable === table;
    if (!control.nextWrite || !scoped) return null;
    const mode = control.nextWrite;
    control.nextWrite = null;
    control.nextWriteTable = null;
    return mode;
  };

  function builder(table, mode, values) {
    const filters = [];
    let columns = '*';
    let orderBy = null;
    let descending = true;
    let maxRows = Infinity;
    let execution;

    const run = () => {
      const rows = list(table);
      const match = (row) => filters.every(([key, value]) => row[key] === value);

      if (mode === 'read') {
        control.reads += 1;
        const found = rows.filter(match);
        if (orderBy) {
          found.sort((a, b) => {
            const left = String(a[orderBy] ?? '');
            const right = String(b[orderBy] ?? '');
            return descending ? right.localeCompare(left) : left.localeCompare(right);
          });
        }
        return { data: found.slice(0, maxRows).map((row) => pick(row, columns)), error: null };
      }

      control.writes.push(`${table}:${mode}`);

      if (mode === 'insert') {
        // 'race'：模拟「① 那次读还没看到、③ 取号之后另一路先插了同一行」这个并发窗口 ——
        // 先把对手行放进表，再按唯一索引返回空结果，让被测代码走「回读那一行、自己刚取的号作废」分支。
        const scopedRace = control.nextWrite === 'race'
          && (control.nextWriteTable === null || control.nextWriteTable === table);
        if (scopedRace) {
          rows.push({ ...DEFAULTS[table]?.(), ...control.raceRow });
          control.nextWrite = null;
          control.nextWriteTable = null;
          return { data: [], error: null };
        }
        const unique = String(values.onConflict ?? '').split(',').map((key) => key.trim()).filter(Boolean);
        if (values.ifAbsent && unique.length && rows.some((row) => unique.every((key) => row[key] === values.row[key]))) {
          return { data: [], error: null }; // 冲突即忽略：空结果代表「已有一行」，交给调用方回读
        }
        const writeMode = takeWriteMode(table);
        if (writeMode === 'reject') return { data: null, error: { code: 'write_rejected', status: 409 } };
        // schema.sql 里由数据库自己填的列（uuid / now()）在假库里也得同样自动出现：
        // 否则断言会拿 undefined 和 undefined 相比，「重放返回同一 id」这种话就成了空话。
        const defaults = DEFAULTS[table] ? DEFAULTS[table]() : {};
        const row = { ...defaults, ...values.row };
        rows.push(row);
        if (writeMode === 'drop' || writeMode === 'throw') throw new Error('simulated write outcome loss');
        return { data: [pick(row, columns)], error: null };
      }

      const writeMode = takeWriteMode(table);
      if (writeMode === 'reject') return { data: null, error: { code: 'write_rejected', status: 409 } };
      const matched = rows.filter(match);
      for (const row of matched) Object.assign(row, values.row);
      if (writeMode === 'drop' || writeMode === 'throw') throw new Error('simulated write outcome loss');
      return { data: matched.map((row) => pick(row, columns)), error: null };
    };

    const chain = {
      eq(key, value) { filters.push([key, value]); return chain; },
      limit(count) { maxRows = count; return chain; },
      order(name, options2) { orderBy = String(name); descending = options2?.ascending === false; return chain; },
      select(names) { if (typeof names === 'string') columns = names; return chain; },
      then(resolve, reject) { execution ??= Promise.resolve().then(run); return execution.then(resolve, reject); },
    };
    return chain;
  }

  return {
    control,
    from(table) {
      return {
        select: (columns) => builder(table, 'read', null).select(columns),
        insert: (row) => builder(table, 'insert', { row, ifAbsent: false }),
        insertIfAbsent: (row, opts) => builder(table, 'insert', { row, onConflict: opts?.onConflict, ifAbsent: true }),
        update: (row) => builder(table, 'update', { row }),
      };
    },
    // 仅测试使用：读取原始行，用于断言库里到底存了什么（例如没有烦恼原文、被拒的那句话没进库）。
    dump: (table) => list(table).map((row) => ({ ...row })),
  };
}
