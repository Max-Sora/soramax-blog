// Pure presentation model. No device, DOM or file access.
const HEADER = "schema,revision,a_start_us,a_end_us,b_start_us,b_end_us,cursor_us,mode";
function saveCSV(data, s) {
    validate(data,s);
    return HEADER+"\n"+["review.v1",data.revision,...s.a,...s.b,s.cursor,s.mode].join(",")+"\n";
}

function restoreCSV(data, text) {
    const rows = text.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\n$/,"").split("\n");
    const fields = rows[1]?.split(",") || [];
    if (rows.length!==2 || rows[0]!==HEADER || fields.length!==8 || fields[0]!=="review.v1" ||
        fields[1]!==data.revision || !fields.slice(2,7).every(v=>/^\d+$/.test(v)))
        throw Error("需使用当前数据版本导出的回放 CSV");
    const [l,r,x,y,t] = fields.slice(2,7).map(Number);
    return validate(data,{a:[l,r],b:[x,y],cursor:t,mode:fields[7]});
}

const reviewRevision="e98d3342e581a0fe09e7c500703a29acf4a3bfbbd10e5c4d1985d087d96bef46";
