import { useState, useEffect, useRef } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { genAI } from '../../lib/gemini';
import { Upload, CheckCircle2, AlertTriangle, XCircle, ChevronRight, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const STEPS = ['Upload', 'Map Columns', 'Validate', 'Import'];

// Allowed Target Fields
const TARGET_FIELDS = [
  'student_name', 'usn', 'admission_number', 'email', 'branch_code', 
  'date', 'session_topic', 'attendance_status', 'IGNORE'
];

export const CSVUpload = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  // File State
  const [file, setFile] = useState(null);
  const [rawHeaders, setRawHeaders] = useState([]);
  const [rawData, setRawData] = useState([]);
  const [fileStats, setFileStats] = useState({ rows: 0, cols: 0, size: 0 });

  // AI Mapping State
  const [mapping, setMapping] = useState({});
  const [detectedFormat, setDetectedFormat] = useState({
    date_format: 'DD/M/YY',
    attendance_convention: 'TRUE/FALSE',
    is_pivoted: false,
    date_columns: []
  });
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingError, setMappingError] = useState(null);

  // Validation State
  const [candidates, setCandidates] = useState([]);
  const [validationStats, setValidationStats] = useState({ clean: 0, warning: 0, error: 0 });
  const [existingStudents, setExistingStudents] = useState([]);

  // Import State
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });
  const [importResult, setImportResult] = useState(null);
  const [importHistory, setImportHistory] = useState([]);

  useEffect(() => {
    fetchImportHistory();
    fetchExistingStudents();
  }, []);

  const fetchImportHistory = async () => {
    const { data } = await supabase.from('import_log').select('*').order('uploaded_at', { ascending: false });
    setImportHistory(data || []);
  };

  const fetchExistingStudents = async () => {
    const { data } = await supabase.from('students').select('id, name, usn');
    setExistingStudents(data || []);
  };

  // --- STEP 1: FILE UPLOAD ---
  const onFileChange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    
    if (f.size > 5 * 1024 * 1024) {
      alert("File is larger than 5MB");
      return;
    }
    
    setFile(f);
    parseFile(f);
  };

  const parseFile = (f) => {
    if (f.name.endsWith('.csv')) {
      Papa.parse(f, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          setRawHeaders(results.meta.fields || []);
          setRawData(results.data || []);
          setFileStats({ rows: results.data.length, cols: (results.meta.fields || []).length, size: f.size });
        }
      });
    } else if (f.name.endsWith('.xlsx')) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, { defval: "" });
        if (data.length > 0) {
          const headers = Object.keys(data[0]);
          setRawHeaders(headers);
          setRawData(data);
          setFileStats({ rows: data.length, cols: headers.length, size: f.size });
        }
      };
      reader.readAsBinaryString(f);
    } else {
      alert("Only .csv or .xlsx allowed");
    }
  };

  const handleStep1Next = async () => {
    setStep(1);
    await callAIAgent();
  };

  // --- STEP 2: AI AGENT ---
  const callAIAgent = async () => {
    if (!genAI) {
      setMappingError("Gemini API key not configured. Please map manually.");
      fallbackMapping();
      return;
    }

    setMappingLoading(true);
    setMappingError(null);

    const systemPrompt = `You are a data mapping assistant for a bootcamp attendance tracker.
We need to map CSV columns to these exact target fields: ${TARGET_FIELDS.join(', ')}.
Analyze the headers and sample data. 
Detect if the data is "pivoted" (dates are column headers, values are attendance markers).
If pivoted, map all date headers to 'date'. Map student info (name, email, usn, etc) to their matching target fields. Map unknown/irrelevant columns to 'IGNORE'.
Respond ONLY with valid JSON.
Schema:
{
  "mapping": { "source_col_1": "target_field", "source_col_2": "target_field" },
  "date_format": "DD/M/YY" | "YYYY-MM-DD" | "OTHER",
  "attendance_convention": "TRUE/FALSE" | "P/A" | "1/0" | "OTHER",
  "is_pivoted": true | false,
  "date_columns": ["date1", "date2"] // only if is_pivoted
}`;

    const userMessage = JSON.stringify({
      headers: rawHeaders,
      sample_data: rawData.slice(0, 5)
    });

    try {
      const model = genAI.getGenerativeModel({
        model: "gemini-2.0-flash",
        generationConfig: { responseMimeType: "application/json", temperature: 0 }
      });
      
      const result = await model.generateContent([systemPrompt, userMessage]);
      const jsonStr = result.response.text();
      const response = JSON.parse(jsonStr);

      // Validate mapping to ensure all returned target fields are valid
      const cleanMapping = {};
      rawHeaders.forEach(h => {
        let mapped = response.mapping?.[h] || 'IGNORE';
        if (!TARGET_FIELDS.includes(mapped) && mapped !== 'date') mapped = 'IGNORE';
        cleanMapping[h] = mapped;
      });

      if (response.is_pivoted && response.date_columns) {
        response.date_columns.forEach(dc => {
          if (cleanMapping[dc]) cleanMapping[dc] = 'date';
        });
      }

      setMapping(cleanMapping);
      setDetectedFormat({
        date_format: response.date_format || 'DD/M/YY',
        attendance_convention: response.attendance_convention || 'TRUE/FALSE',
        is_pivoted: !!response.is_pivoted,
        date_columns: response.date_columns || []
      });
    } catch (err) {
      console.error(err);
      setMappingError("AI mapping failed or timed out. Please map manually.");
      fallbackMapping();
    } finally {
      setMappingLoading(false);
    }
  };

  const fallbackMapping = () => {
    const m = {};
    rawHeaders.forEach(h => { m[h] = 'IGNORE'; });
    setMapping(m);
  };

  const handleMappingChange = (col, val) => {
    setMapping(prev => ({ ...prev, [col]: val }));
  };

  const handleStep2Next = () => {
    setStep(2);
    runValidation();
  };

  // --- STEP 3: UNPIVOT & VALIDATE ---
  const runValidation = () => {
    let unpivoted = [];

    // Parse logic simple implementation
    const parseDateStr = (dateStr, fmt) => {
      // Basic fallback to standard Date parsing if not DD/M/YY
      // In a real robust app, use date-fns. Here we'll do simple split for DD/M/YY
      if (!dateStr) return null;
      if (fmt === 'DD/M/YY' || fmt === 'DD/MM/YYYY') {
        const parts = dateStr.split(/[-/]/);
        if (parts.length === 3) {
          let y = parseInt(parts[2]);
          if (y < 100) y += 2000;
          const m = parseInt(parts[1]).toString().padStart(2, '0');
          const d = parseInt(parts[0]).toString().padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
      }
      // Fallback
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return d.toISOString().split('T')[0];
    };

    const isPresent = (val, conv) => {
      if (val === undefined || val === null || val === '') return null; // empty = no record
      const s = String(val).toUpperCase().trim();
      if (s === 'TRUE' || s === 'P' || s === '1' || s === 'PRESENT' || s === 'Y' || s === 'YES') return true;
      if (s === 'FALSE' || s === 'A' || s === '0' || s === 'ABSENT' || s === 'N' || s === 'NO') return false;
      return null;
    };

    // Unpivot Data
    if (detectedFormat.is_pivoted) {
      const dateCols = Object.keys(mapping).filter(k => mapping[k] === 'date');
      
      rawData.forEach((row, idx) => {
        // Extract student fields
        const studentInfo = {};
        Object.keys(mapping).forEach(k => {
          if (mapping[k] !== 'IGNORE' && mapping[k] !== 'date') {
            studentInfo[mapping[k]] = row[k];
          }
        });

        // Skip blank/summary rows entirely
        if (!studentInfo.student_name || String(studentInfo.student_name).toLowerCase().includes('total')) return;

        dateCols.forEach(dateCol => {
          const rawVal = row[dateCol];
          const present = isPresent(rawVal, detectedFormat.attendance_convention);
          
          if (present !== null) { // Skip empty cells
            unpivoted.push({
              id: `${idx}-${dateCol}`,
              ...studentInfo,
              raw_date: dateCol,
              parsed_date: parseDateStr(dateCol, detectedFormat.date_format),
              present,
              status: 'clean',
              reason: '',
              source_row: idx
            });
          }
        });
      });
    } else {
      // Flat CSV
      rawData.forEach((row, idx) => {
        const rec = { id: `flat-${idx}`, source_row: idx, status: 'clean', reason: '' };
        Object.keys(mapping).forEach(k => {
          if (mapping[k] !== 'IGNORE') {
            rec[mapping[k]] = row[k];
          }
        });
        
        if (!rec.student_name || String(rec.student_name).toLowerCase().includes('total')) return;

        rec.parsed_date = parseDateStr(rec.date, detectedFormat.date_format);
        const present = isPresent(rec.attendance_status, detectedFormat.attendance_convention);
        
        if (present !== null) {
          rec.present = present;
          unpivoted.push(rec);
        }
      });
    }

    // Validation Pass
    let stats = { clean: 0, warning: 0, error: 0 };
    
    unpivoted = unpivoted.map(rec => {
      let status = 'clean';
      let reason = [];

      if (!rec.student_name) { status = 'error'; reason.push("Missing name"); }
      if (!rec.usn) { status = 'error'; reason.push("Missing USN"); }
      if (!rec.parsed_date) { status = 'error'; reason.push(`Invalid date format (${rec.raw_date || rec.date})`); }
      else if (new Date(rec.parsed_date) > new Date() || new Date(rec.parsed_date) < new Date('2025-08-04')) {
        status = 'error'; reason.push("Date out of bounds");
      }

      // Check student exists
      if (rec.usn && !existingStudents.some(s => s.usn === rec.usn)) {
        if (status !== 'error') {
          status = 'warning';
          reason.push("New USN (will create student)");
        }
      }

      stats[status]++;
      return { ...rec, status, reason: reason.join(", ") };
    });

    setCandidates(unpivoted);
    setValidationStats(stats);
  };

  const excludeRow = (id) => {
    const updated = candidates.map(c => c.id === id ? { ...c, status: 'excluded' } : c);
    setCandidates(updated);
    
    // Recalc stats
    let s = { clean: 0, warning: 0, error: 0 };
    updated.forEach(c => { if(c.status !== 'excluded') s[c.status]++; });
    setValidationStats(s);
  };

  const handleStep3Next = () => {
    setStep(3);
    executeImport();
  };

  // --- STEP 4: IMPORT BATCHES ---
  const executeImport = async () => {
    setImporting(true);
    const validRows = candidates.filter(c => c.status !== 'error' && c.status !== 'excluded');
    setImportProgress({ current: 0, total: validRows.length });

    try {
      const uBy = user?.user_metadata?.display_name || 'Mentor';
      
      // 1. Create import_log
      const { data: logData, error: logErr } = await supabase.from('import_log').insert({
        filename: file.name,
        uploaded_by: uBy,
        total_rows: fileStats.rows,
        imported_rows: 0,
        skipped_rows: 0,
        status: 'in_progress',
        column_mapping: JSON.stringify(mapping)
      }).select('id').single();

      if (logErr) throw logErr;
      const importId = logData.id;

      // Collect unique sessions and students
      const uniqueDates = [...new Set(validRows.map(r => r.parsed_date))];
      const uniqueStudentsMap = new Map();
      validRows.forEach(r => uniqueStudentsMap.set(r.usn, { name: r.student_name, email: r.email, branch_code: r.branch_code || 'UNK', admission_number: r.admission_number }));

      // 2. Upsert Sessions
      for (const d of uniqueDates) {
        const monthNum = new Date(d).getMonth() + 1;
        await supabase.from('sessions').upsert({
          date: d,
          topic: `Imported Session (${d})`, // Fallback topic if it doesn't exist
          month_number: monthNum
        }, { onConflict: 'date' });
      }

      // Fetch resolving sessions map
      const { data: allSess } = await supabase.from('sessions').select('id, date');
      const sessMap = {};
      allSess.forEach(s => sessMap[s.date] = s.id);

      // 3. Upsert Students
      const stdToUpsert = Array.from(uniqueStudentsMap.entries()).map(([usn, data]) => ({
        usn,
        name: data.name,
        email: data.email,
        branch_code: data.branch_code,
        admission_number: data.admission_number
      }));
      if (stdToUpsert.length > 0) {
        await supabase.from('students').upsert(stdToUpsert, { onConflict: 'usn' });
      }

      // Fetch resolving students map
      const { data: allStd } = await supabase.from('students').select('id, usn');
      const stdMap = {};
      allStd.forEach(s => stdMap[s.usn] = s.id);

      // 4. Batch Insert Attendance
      const attRecords = validRows.map(r => ({
        student_id: stdMap[r.usn],
        session_id: sessMap[r.parsed_date],
        present: r.present,
        marked_by: 'csv_import',
        import_id: importId
      })).filter(r => r.student_id && r.session_id);

      // Batch 50 at a time
      const batchSize = 50;
      let imported = 0;
      
      for (let i = 0; i < attRecords.length; i += batchSize) {
        const batch = attRecords.slice(i, i + batchSize);
        await supabase.from('attendance').upsert(batch, { onConflict: 'student_id,session_id' });
        imported += batch.length;
        setImportProgress({ current: imported, total: validRows.length });
      }

      // 5. Update Log
      await supabase.from('import_log').update({
        status: 'completed',
        imported_rows: imported,
        skipped_rows: candidates.length - imported
      }).eq('id', importId);

      setImportResult({ success: true, imported, skipped: candidates.length - imported });
      fetchImportHistory();

    } catch (err) {
      console.error(err);
      setImportResult({ success: false, error: err.message });
    } finally {
      setImporting(false);
    }
  };

  const resetPipeline = () => {
    setStep(0);
    setFile(null);
    setRawHeaders([]);
    setRawData([]);
    setCandidates([]);
    setMapping({});
    setImportResult(null);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-24">
      <h1 className="text-h1 text-primary">Upload Attendance CSV</h1>

      {/* Steps Indicator */}
      <div className="flex items-center justify-between relative px-4">
        <div className="absolute left-8 right-8 top-1/2 h-0.5 bg-surface-inset -z-10 transform -translate-y-1/2"></div>
        {STEPS.map((lbl, i) => (
          <div key={i} className="flex flex-col items-center gap-2 bg-canvas px-4">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm border-2
              ${step > i ? 'bg-success-bg border-success-border text-success-fg' : 
                step === i ? 'bg-accent-glow border-accent-glow text-white' : 
                'bg-surface border-subtle text-tertiary'}`}>
              {step > i ? <Check size={16} strokeWidth={3} /> : i + 1}
            </div>
            <span className={`text-label uppercase ${step === i ? 'text-primary' : 'text-tertiary'}`}>{lbl}</span>
          </div>
        ))}
      </div>

      {/* STEP 1 */}
      {step === 0 && (
        <div className="card">
          <h2 className="text-h2 text-primary mb-6">Select File</h2>
          <label className={`block border-2 border-dashed ${file ? 'border-accent-glow bg-accent-glow-soft' : 'border-default bg-surface'} rounded-2xl p-12 text-center cursor-pointer transition-colors hover:border-accent-glow hover:bg-accent-glow-soft`}>
            <input type="file" accept=".csv,.xlsx" onChange={onFileChange} className="hidden" />
            <Upload size={32} className="mx-auto text-tertiary mb-4" />
            <p className="text-body-lg text-primary mb-2">Drop your CSV or XLSX here</p>
            <p className="text-caption text-secondary">Max file size 5MB. Must contain headers.</p>
          </label>

          {file && (
            <div className="mt-6 flex items-center justify-between p-4 bg-surface-inset rounded-lg border border-subtle">
              <div>
                <p className="text-body font-medium text-primary">{file.name}</p>
                <p className="text-caption text-secondary">{fileStats.rows} rows • {fileStats.cols} columns • {(fileStats.size / 1024).toFixed(1)} KB</p>
              </div>
              <button onClick={handleStep1Next} className="btn-primary flex items-center gap-2">
                Next Step <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 2 */}
      {step === 1 && (
        <div className="card">
          <h2 className="text-h2 text-primary mb-6">Map Columns</h2>
          
          {mappingLoading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <div className="w-12 h-12 rounded-full border-4 border-accent-glow border-t-transparent animate-spin mb-4"></div>
              <p className="text-body text-secondary">AI Agent is analyzing your headers...</p>
            </div>
          ) : (
            <div className="space-y-8">
              {mappingError && (
                <div className="p-4 bg-warning-bg border border-warning-border rounded-lg text-warning-fg flex items-start gap-3">
                  <AlertTriangle size={20} className="shrink-0" />
                  <p className="text-body">{mappingError}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-4 p-4 bg-surface-inset rounded-lg border border-subtle">
                <div className="text-caption text-secondary uppercase tracking-wider w-full mb-1">AI Detected Format</div>
                <div className="pill bg-surface border-subtle text-primary">Layout: {detectedFormat.is_pivoted ? 'Pivoted Dates' : 'Standard'}</div>
                <div className="pill bg-surface border-subtle text-primary">Dates: {detectedFormat.date_format}</div>
                <div className="pill bg-surface border-subtle text-primary">Attendance: {detectedFormat.attendance_convention}</div>
              </div>

              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Source Column (from CSV)</th>
                      <th>Target Field</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rawHeaders.map((h, i) => (
                      <tr key={i}>
                        <td className="font-mono text-body-sm text-secondary">{h}</td>
                        <td>
                          <select 
                            value={mapping[h] || 'IGNORE'} 
                            onChange={(e) => handleMappingChange(h, e.target.value)}
                            className="input w-full max-w-xs"
                          >
                            <option value="IGNORE">-- IGNORE --</option>
                            {TARGET_FIELDS.filter(tf => tf !== 'IGNORE').map(tf => (
                              <option key={tf} value={tf}>{tf}</option>
                            ))}
                            <option value="date">date (for pivoted headers)</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center pt-6 border-t border-subtle">
                <button onClick={() => setStep(0)} className="btn-secondary">Back</button>
                <button onClick={handleStep2Next} className="btn-primary">Validate Data</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 3 */}
      {step === 2 && (
        <div className="card">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-h2 text-primary">Validation Preview</h2>
            <div className="flex gap-4">
              <span className="pill bg-surface-inset text-primary border-subtle">
                <span className="text-success-fg">●</span> {validationStats.clean} Ready
              </span>
              <span className="pill bg-surface-inset text-primary border-subtle">
                <span className="text-warning-fg">●</span> {validationStats.warning} Warnings
              </span>
              <span className="pill bg-surface-inset text-primary border-subtle">
                <span className="text-danger-fg">●</span> {validationStats.error} Errors
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[500px] border border-subtle rounded-xl">
            <table className="table w-full relative">
              <thead className="sticky top-0 bg-surface z-10 shadow-sm">
                <tr>
                  <th>Status</th>
                  <th>Student Name</th>
                  <th>USN</th>
                  <th>Date</th>
                  <th>Present</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <tr key={c.id} className={`${c.status === 'error' ? 'bg-danger-bg/5' : c.status === 'warning' ? 'bg-warning-bg/5' : ''}`}>
                    <td className="w-1">
                      <div className={`w-1 h-full absolute left-0 top-0 bottom-0 ${c.status === 'clean' ? 'bg-success-fg' : c.status === 'error' ? 'bg-danger-fg' : c.status === 'warning' ? 'bg-warning-fg' : 'bg-tertiary'}`}></div>
                      {c.status === 'error' && <XCircle size={16} className="text-danger-fg" />}
                      {c.status === 'warning' && <AlertTriangle size={16} className="text-warning-fg" />}
                      {c.status === 'clean' && <CheckCircle2 size={16} className="text-success-fg" />}
                    </td>
                    <td>{c.student_name}</td>
                    <td className="font-mono">{c.usn}</td>
                    <td>{c.parsed_date}</td>
                    <td>{c.present ? 'Yes' : 'No'}</td>
                    <td>
                      {c.status !== 'clean' && c.status !== 'excluded' && (
                        <div className="flex items-center gap-2">
                          <span className="text-caption text-secondary">{c.reason}</span>
                          <button onClick={() => excludeRow(c.id)} className="text-caption text-danger-fg hover:underline ml-2">Exclude</button>
                        </div>
                      )}
                      {c.status === 'excluded' && <span className="text-caption text-tertiary">Excluded</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-between items-center pt-6 mt-6 border-t border-subtle">
            <button onClick={() => setStep(1)} className="btn-secondary">Back</button>
            <button 
              onClick={handleStep3Next} 
              disabled={validationStats.error > 0} 
              className="btn-primary disabled:opacity-50"
            >
              {validationStats.error > 0 ? 'Fix Errors to Continue' : 'Start Import'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4 */}
      {step === 3 && (
        <div className="card">
          <h2 className="text-h2 text-primary mb-6">Import Status</h2>
          
          {importing ? (
            <div className="space-y-6">
              <div className="flex justify-between text-body">
                <span className="text-secondary">Importing records...</span>
                <span className="text-primary font-mono">{importProgress.current} / {importProgress.total}</span>
              </div>
              <div className="w-full h-2 bg-surface-inset rounded-full overflow-hidden">
                <div 
                  className="h-full bg-accent-glow transition-all duration-300 ease-out"
                  style={{ width: `${importProgress.total > 0 ? (importProgress.current / importProgress.total) * 100 : 0}%` }}
                ></div>
              </div>
            </div>
          ) : importResult ? (
            <div className="text-center space-y-6 py-8">
              {importResult.success ? (
                <>
                  <div className="w-16 h-16 rounded-full bg-success-bg border-2 border-success-border flex items-center justify-center mx-auto text-success-fg">
                    <CheckCircle2 size={32} />
                  </div>
                  <h3 className="text-display-sm text-primary">Import Successful</h3>
                  <p className="text-body-lg text-secondary">
                    Imported <span className="text-primary font-bold">{importResult.imported}</span> attendance records.<br/>
                    Skipped {importResult.skipped} records.
                  </p>
                  <div className="pt-6">
                    <button onClick={resetPipeline} className="btn-primary">Upload Another File</button>
                    <button onClick={() => navigate('/dashboard')} className="btn-secondary ml-4">Go to Dashboard</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-full bg-danger-bg border-2 border-danger-border flex items-center justify-center mx-auto text-danger-fg">
                    <XCircle size={32} />
                  </div>
                  <h3 className="text-display-sm text-primary">Import Failed</h3>
                  <p className="text-body text-danger-fg">{importResult.error}</p>
                  <button onClick={() => setStep(2)} className="btn-secondary mt-6">Back to Validation</button>
                </>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* Import History */}
      {step === 0 && importHistory.length > 0 && (
        <div className="card">
          <h2 className="text-h3 text-primary mb-4">Past Imports</h2>
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Date</th>
                  <th>Uploaded By</th>
                  <th>Imported</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.map(log => (
                  <tr key={log.id}>
                    <td className="text-body font-medium">{log.filename}</td>
                    <td className="font-mono text-caption text-secondary">{new Date(log.uploaded_at).toLocaleString()}</td>
                    <td className="text-secondary">{log.uploaded_by}</td>
                    <td className="font-mono">{log.imported_rows} / {log.total_rows}</td>
                    <td>
                      <span className={`pill ${log.status === 'completed' ? 'pill-success' : log.status === 'failed' ? 'pill-danger' : 'bg-warning-bg text-warning-fg border-warning-border'}`}>
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
