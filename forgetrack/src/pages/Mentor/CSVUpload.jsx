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
  const [sheets, setSheets] = useState([]); // [{name, data}]
  const [selectedSheets, setSelectedSheets] = useState([]); // [name]
  const [rawHeaders, setRawHeaders] = useState([]);
  const [rawData, setRawData] = useState([]);
  const [fileStats, setFileStats] = useState({ rows: 0, cols: 0, size: 0 });

  // AI Mapping State
  const [mapping, setMapping] = useState({});
  const [classDays, setClassDays] = useState(['Monday', 'Wednesday', 'Friday']);
  const [detectedFormat, setDetectedFormat] = useState({
    date_format: 'DD/M/YY',
    attendance_convention: 'TRUE/FALSE',
    is_pivoted: false,
    date_columns: [],
    missing_headers: false,
    default_date: new Date().toISOString().split('T')[0]
  });
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingError, setMappingError] = useState(null);

  // Validation & Conflict State
  const [candidates, setCandidates] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [validationStats, setValidationStats] = useState({ clean: 0, warning: 0, error: 0, conflict: 0 });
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
          setSheets([{ name: 'Main', data: results.data, headers: results.meta.fields || [] }]);
          setSelectedSheets(['Main']);
        }
      });
    } else if (f.name.endsWith('.xlsx')) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const dataArr = new Uint8Array(evt.target.result);
          const wb = XLSX.read(dataArr, { type: 'array' });
          const allSheets = wb.SheetNames.map(name => {
            const ws = wb.Sheets[name];
            // Get all rows as 2D array first to find the header row
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
            
            // Find the first row that looks like it has headers (contains Name, USN, or many columns)
            let headerIdx = 0;
            for (let i = 0; i < Math.min(rows.length, 10); i++) {
              const row = rows[i];
              const hasKeywords = row.some(cell => {
                const s = String(cell).toLowerCase();
                return s.includes('name') || s.includes('usn') || s.includes('date') || s.includes('email');
              });
              if (hasKeywords) {
                headerIdx = i;
                break;
              }
            }

            // Slice rows from the header row onwards
            const headerRow = rows[headerIdx];
            const dataRows = rows.slice(headerIdx + 1);
            
            // Convert to JSON objects using the detected header row
            const data = dataRows.map(row => {
              const obj = {};
              headerRow.forEach((h, idx) => {
                const key = h || `__EMPTY_${idx}`;
                obj[key] = row[idx] || "";
              });
              return obj;
            });

            const headers = headerRow.filter(h => h).length > 0 ? headerRow.map((h, i) => h || `__EMPTY_${i}`) : [];
            return { name, data, headers };
          });
          
          if (allSheets.length === 0) throw new Error("No sheets found in Excel file");
          
          setSheets(allSheets);
          setSelectedSheets([allSheets[0].name]);
        } catch (err) {
          console.error("XLSX Parse Error:", err);
          alert("Failed to read Excel file: " + err.message);
        }
      };
      reader.readAsArrayBuffer(f);
    } else {
      alert("Only .csv or .xlsx allowed");
    }
  };

  const handleStep1Next = async () => {
    if (file.name.endsWith('.xlsx') && selectedSheets.length === 0) {
      alert("Please select at least one sheet");
      return;
    }

    // Merge data from selected sheets
    const selectedData = sheets.filter(s => selectedSheets.includes(s.name));
    const mergedHeaders = [...new Set(selectedData.flatMap(s => s.headers))];
    const mergedData = selectedData.flatMap(s => s.data);

    setRawHeaders(mergedHeaders);
    setRawData(mergedData);
    setStep(1);
    await callAIAgent(mergedHeaders, mergedData.slice(0, 5));
  };

  // --- STEP 2: AI AGENT ---
  const callAIAgent = async (headers, sample) => {
    if (!genAI || import.meta.env.VITE_GEMINI_API_KEY === 'your_gemini_api_key') {
      setMappingError("Gemini API key not configured or using placeholder. Using Smart Fallback mapping.");
      fallbackMapping(headers);
      return;
    }

    setMappingLoading(true);
    setMappingError(null);

    const systemPrompt = `You are a data mapping assistant for a bootcamp attendance tracker.
We need to map CSV columns to these exact target fields: ${TARGET_FIELDS.join(', ')}.
Analyze the headers and sample data. 

CONSTRAINTS:
1. Detect if the data is "pivoted" (dates are column headers, values are attendance markers).
2. Detect "missing headers" (e.g., column headers are "Session 1", "Session 2" instead of dates).
3. If headers are missing or not dates, flag "missing_headers": true and suggest date mappings if possible.
4. The bootcamp usually has classes on: ${classDays.join(', ')}. Use this for date inference if needed.
5. If pivoted, map all date/session columns to 'date'. Map student info (name, email, usn, etc) to their matching target fields. Map unknown/irrelevant columns to 'IGNORE'.

Respond ONLY with valid JSON.
Schema:
{
  "mapping": { "source_col_1": "target_field", "source_col_2": "target_field" },
  "date_format": "DD/M/YY" | "YYYY-MM-DD" | "OTHER",
  "attendance_convention": "TRUE/FALSE" | "P/A" | "1/0" | "OTHER",
  "is_pivoted": true | false,
  "missing_headers": true | false,
  "date_columns": ["col1", "col2"],
  "date_suggestions": { "col1": "YYYY-MM-DD", "col2": "YYYY-MM-DD" } // only if missing_headers
}`;

    const userMessage = JSON.stringify({
      headers: headers,
      sample_data: sample
    });

    try {
      console.log("Calling Gemini with headers:", headers);
      const tryModels = ["gemini-1.5-flash", "gemini-1.5-flash-latest", "gemini-pro", "gemini-1.5-pro"];
      let success = false;
      let lastError = null;

      for (const modelName of tryModels) {
        if (success) break;
        try {
          console.log(`Trying model: ${modelName} (v1)...`);
          // Force v1 API version which is often more stable for these models
          const model = genAI.getGenerativeModel({ model: modelName }, { apiVersion: 'v1' });
          const result = await model.generateContent([systemPrompt, userMessage]);
          let jsonStr = result.response.text();
          
          if (jsonStr.includes('```json')) {
            jsonStr = jsonStr.split('```json')[1].split('```')[0].trim();
          } else if (jsonStr.includes('```')) {
            jsonStr = jsonStr.split('```')[1].split('```')[0].trim();
          }
          
          const response = JSON.parse(jsonStr);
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
            date_columns: response.date_columns || [],
            missing_headers: !!response.missing_headers,
            date_suggestions: response.date_suggestions || {}
          });
          success = true;
          console.log(`Successfully mapped using ${modelName}`);
        } catch (err) {
          console.warn(`Model ${modelName} failed:`, err.message);
          lastError = err;
        }
      }

      if (!success) {
        throw lastError || new Error("All models failed");
      }
    } catch (err) {
      const errorMsg = err.message || String(err);
      if (!errorMsg.includes('404')) {
        console.error("AI Mapping error:", err);
      } else {
        console.warn("Gemini model not available for this API key. Using Smart Fallback.");
      }
      setMappingError("Using Smart Fallback mapping (AI unavailable).");
      fallbackMapping(headers);
    } finally {
      setMappingLoading(false);
    }
  };

  const fallbackMapping = (headers) => {
  console.log("Running Smart Fallback for headers:", headers);
  console.log("RAW HEADERS FOR DEBUG:", JSON.stringify(headers));
  setMappingError(null);
    const m = {};
    const dateCols = [];
    
    headers.forEach(h => { 
      const lower = String(h).toLowerCase().trim();
      let target = 'IGNORE';
      
      // Student Info
      if (lower === 'name' || lower === 'student name' || lower === 'full name' || lower.includes('student_name') || lower === 'student') {
        target = 'student_name';
      } else if (lower === 'usn' || lower.includes('usn') || lower.includes('university') || lower.includes('roll') || lower === 'id' || lower === 'reg' || lower.includes('registration')) {
        target = 'usn';
      } else if (lower.includes('email') || lower.includes('mail')) {
        target = 'email';
      } else if (lower.includes('branch') || lower.includes('dept') || lower.includes('course')) {
        target = 'branch_code';
      } else if (lower.includes('admission') || lower.includes('adm')) {
        target = 'admission_number';
      } else if (lower === 'sl no' || lower === 'no' || lower === 's.no' || lower === '#' || lower.includes('serial')) {
        target = 'IGNORE';
      }
      
    // Dates / Sessions (Pivoted Headers)
    // Matches: 30/04, 30/4/26, 2026-05-01, Day 1, Session 1, 09-May, May 09, 09/05, etc.
    const datePattern = /(\d{1,4}[\/\-\.]\d{1,2})|(\d{1,2}[\/\-\.]\d{1,4})|(\b(day|session|week|s|sess)\s*\d+)|(\d{1,2}[\s\-](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))|((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s\-]\d{1,2})/i;
    
    if (lower === 'attendance' || lower === 'status' || lower === 'present' || lower.includes('attendance_status')) {
      target = 'attendance_status';
    } else if (datePattern.test(lower) || lower.includes('date') || (lower.length >= 4 && lower.length <= 12 && !isNaN(Date.parse(lower.replace(/-/g, ' '))))) {
      target = 'date';
      dateCols.push(h);
    }
    
    m[h] = target;
  });

  // If NO dates were detected, but we have many columns, let's look for anything that looks like a session number
  if (dateCols.length === 0 && headers.length > 5) {
    console.log("No dates detected in 1st pass, trying numeric detection...");
    headers.forEach(h => {
      const lower = String(h).toLowerCase().trim();
      if (m[h] === 'IGNORE' && /\d+/.test(lower) && lower.length <= 8) {
        m[h] = 'date';
        dateCols.push(h);
      }
    });
  }

  console.log("Smart Fallback Result:", m);
  console.log("Detected Date Columns:", dateCols);
  setMapping(m);
    
    setDetectedFormat(prev => ({
      ...prev,
      is_pivoted: dateCols.length > 1,
      date_columns: dateCols
    }));
  };

  const handleMappingChange = (col, val) => {
    setMapping(prev => ({ ...prev, [col]: val }));
  };

  const handleStep2Next = async () => {
    setStep(2);
    await runValidation();
  };

  // --- STEP 3: UNPIVOT & VALIDATE ---
  const runValidation = async () => {
    let unpivoted = [];
    
    // Fetch existing sessions for duplication check
    const { data: existingSessions } = await supabase.from('sessions').select('date, topic');
    const existingDates = new Set(existingSessions?.map(s => s.date) || []);

    // Parse logic simple implementation
    const parseDateStr = (dateStr, fmt) => {
      try {
        if (!dateStr) return null;
        
        // Try to parse as a standard JS date first (handles ISO, some common formats)
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) {
          return d.toISOString().split('T')[0];
        }

        // Custom DD/MM/YY parser
        const parts = dateStr.split(/[\/\-]/);
        if (parts.length === 3) {
          let [day, month, year] = parts;
          if (year.length === 2) year = '20' + year;
          return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        }
        
        // If it looks like 'Day X' or 'Session X', we keep it as is (will be session topic)
        if (/day|session/i.test(dateStr)) return dateStr;

        return null;
      } catch (err) { return null; }
    };

    const isPresent = (val, convention) => {
      if (val === undefined || val === null || val === "") return false; // Treat empty as Absent
      if (typeof val === 'boolean') return val;
      const s = String(val).toUpperCase().trim();
      
      if (convention === 'TRUE/FALSE') return s === 'TRUE' || s === 'T' || s === '1';
      if (convention === 'P/A') return s === 'P' || s === 'PRESENT';
      if (convention === '1/0') return s === '1';
      
      // Universal fallback check
      if (['TRUE', 'P', '1', 'PRESENT', 'Y', 'YES', 'CHECKED', 'CORRECT'].includes(s)) return true;
      if (['FALSE', 'A', '0', 'ABSENT', 'N', 'NO', 'UNCHECKED', 'WRONG'].includes(s)) return false;
      
      // Numeric fallback: if it's a number and > 0, treat as present (e.g. score or count)
      if (!isNaN(parseFloat(val)) && parseFloat(val) > 0) return true;
      if (!isNaN(parseFloat(val)) && parseFloat(val) === 0) return false;
      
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
            let parsed_date = parseDateStr(dateCol, detectedFormat.date_format);
            
            // Apply AI date suggestion if headers are missing/not dates
            if (detectedFormat.missing_headers && detectedFormat.date_suggestions?.[dateCol]) {
              parsed_date = detectedFormat.date_suggestions[dateCol];
            }

            unpivoted.push({
              id: `${idx}-${dateCol}`,
              ...studentInfo,
              raw_date: dateCol,
              parsed_date,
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
        
        if (!rec.student_name && !rec.usn) return; // Skip completely blank rows
        if (String(rec.student_name || "").toLowerCase().includes('total')) return; // Skip summary rows

        rec.parsed_date = parseDateStr(rec.date, detectedFormat.date_format) || detectedFormat.default_date;
        const present = isPresent(rec.attendance_status, detectedFormat.attendance_convention);
        
        if (present !== null) {
          rec.present = present;
        } else {
          rec.status = 'error';
          rec.reason = 'Invalid Attendance Value';
        }

        if (!rec.usn) {
          rec.status = 'error';
          rec.reason = 'Missing Student USN';
        }

        unpivoted.push(rec);
      });
    }

    console.log("Starting Validation for rawData size:", rawData.length);
    console.log("Current Mapping:", mapping);
    console.log("Detected Format:", detectedFormat);
    if (rawData.length > 0) console.log("Sample First Row:", rawData[0]);

    // Validation Pass
    let stats = { clean: 0, warning: 0, error: 0, conflict: 0 };
    
    unpivoted = unpivoted.map((rec, idx) => {
      if (idx === 0) console.log("Processing first unpivoted record:", rec);
      let status = rec.status || 'clean';
      let reasons = rec.reason ? [rec.reason] : [];

      // Field Validation
      if (!rec.student_name) { if (status !== 'error') status = 'error'; reasons.push("Missing Name"); }
      if (!rec.usn) { if (status !== 'error') status = 'error'; reasons.push("Missing USN"); }
      if (rec.present === undefined || rec.present === null) { if (status !== 'error') status = 'error'; reasons.push("Invalid Attendance Value"); }
      
      // Date Validation
      if (!rec.parsed_date) { 
        status = 'error'; 
        reasons.push("Missing Date"); 
      }

      // Business Logic Validation (Student Existence & Conflicts)
      if (status !== 'error') {
        const studentExists = existingStudents.some(s => s.usn === rec.usn);
        if (!studentExists) {
          status = 'warning';
          reasons.push("New Student (OK)");
        }

        if (rec.parsed_date && existingDates.has(rec.parsed_date)) {
          status = 'conflict';
          reasons.push("Already Imported");
        }
      }

      stats[status]++;
      return { ...rec, status, reason: [...new Set(reasons)].join(", ") };
    });

    setCandidates(unpivoted);
    setValidationStats(stats);
  };

  const excludeRow = (id) => {
    const updated = candidates.map(c => c.id === id ? { ...c, status: 'excluded' } : c);
    setCandidates(updated);
    
    // Recalc stats
    let s = { clean: 0, warning: 0, error: 0, conflict: 0 };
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

      // Calculate Summary for UI
      const studentStats = {};
      validRows.forEach(r => {
        if (!studentStats[r.usn]) studentStats[r.usn] = { name: r.student_name, count: 0 };
        if (r.present) studentStats[r.usn].count++;
      });

      const sortedStats = Object.values(studentStats).sort((a, b) => b.count - a.count);
      const summary = {
        highest: sortedStats.slice(0, 3),
        lowest: sortedStats.slice(-3).reverse()
      };

      setImportResult({ success: true, imported, skipped: candidates.length - imported, summary });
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
            <div className="mt-6 space-y-6">
              {file.name.endsWith('.xlsx') && sheets.length > 1 && (
                <div className="p-4 bg-surface-inset rounded-xl border border-subtle">
                  <p className="text-label uppercase text-tertiary mb-3">Select Sheets to Import</p>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {sheets.map(s => (
                      <label key={s.name} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all ${selectedSheets.includes(s.name) ? 'border-accent-glow bg-accent-glow-soft text-primary' : 'border-subtle bg-surface text-secondary'}`}>
                        <input 
                          type="checkbox" 
                          checked={selectedSheets.includes(s.name)}
                          onChange={() => {
                            setSelectedSheets(prev => 
                              prev.includes(s.name) ? prev.filter(x => x !== s.name) : [...prev, s.name]
                            );
                          }}
                          className="w-4 h-4 rounded border-subtle text-accent-glow focus:ring-accent-glow"
                        />
                        <span className="text-body-sm truncate">{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between p-4 bg-surface-inset rounded-lg border border-subtle">
                <div>
                  <p className="text-body font-medium text-primary">{file.name}</p>
                  <p className="text-caption text-secondary">
                    {file.name.endsWith('.xlsx') ? `${sheets.length} sheets found` : `${fileStats.rows} rows detected`}
                  </p>
                </div>
                <button onClick={handleStep1Next} className="btn-primary flex items-center gap-2">
                  Next Step <ChevronRight size={16} />
                </button>
              </div>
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
              <p className="text-body text-secondary mb-4">AI Agent is analyzing your headers...</p>
              <button 
                onClick={() => { setMappingLoading(false); fallbackMapping(rawHeaders); }}
                className="btn-secondary text-sm"
              >
                Skip AI & Map Manually
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {mappingError && (
                <div className="p-4 bg-warning-bg border border-warning-border rounded-xl flex flex-col md:flex-row items-center justify-between gap-4">
                  <div className="flex items-start gap-3 text-warning-fg">
                    <AlertTriangle size={20} className="shrink-0 mt-0.5" />
                    <p className="text-body">{mappingError}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-4 p-5 bg-accent-glow-soft border-2 border-accent-glow rounded-xl">
                  <div className="text-label text-accent-glow font-bold uppercase tracking-wider w-full mb-1">Layout Settings</div>
                  <label className="flex items-center gap-4 cursor-pointer p-2 hover:bg-white/50 rounded-lg transition-colors">
                    <input 
                      type="checkbox" 
                      checked={detectedFormat.is_pivoted}
                      onChange={(e) => setDetectedFormat(prev => ({ ...prev, is_pivoted: e.target.checked }))}
                      className="w-6 h-6 rounded border-accent-glow text-accent-glow focus:ring-accent-glow"
                    />
                    <div>
                      <span className="text-body font-bold text-primary block">Pivoted Layout (Dates in headers)</span>
                      <span className="text-caption text-secondary">Check this if your CSV has dates as column names.</span>
                    </div>
                  </label>
                </div>

                <div className={`p-4 rounded-lg border ${detectedFormat.date_columns.length === 0 ? 'bg-warning-bg border-warning-border animate-pulse' : 'bg-surface-inset border-subtle'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-caption text-secondary uppercase tracking-wider">Default Date</div>
                    {detectedFormat.date_columns.length === 0 && <span className="text-[10px] bg-warning-fg text-white px-1.5 py-0.5 rounded">REQUIRED</span>}
                  </div>
                  <p className="text-[11px] text-tertiary mb-3">No date columns found in CSV. Please pick a date for this import.</p>
                  <input 
                    type="date" 
                    value={detectedFormat.default_date || new Date().toISOString().split('T')[0]}
                    onChange={(e) => setDetectedFormat(prev => ({ ...prev, default_date: e.target.value }))}
                    className="input w-full"
                  />
                </div>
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
                <span className="text-accent-glow">●</span> {validationStats.conflict} Conflicts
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
                      <div className={`w-1 h-full absolute left-0 top-0 bottom-0 ${c.status === 'clean' ? 'bg-success-fg' : c.status === 'error' ? 'bg-danger-fg' : c.status === 'warning' ? 'bg-warning-fg' : c.status === 'conflict' ? 'bg-accent-glow' : 'bg-tertiary'}`}></div>
                      {c.status === 'error' && <XCircle size={16} className="text-danger-fg" />}
                      {c.status === 'warning' && <AlertTriangle size={16} className="text-warning-fg" />}
                      {c.status === 'conflict' && <AlertTriangle size={16} className="text-accent-glow" />}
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
              disabled={validationStats.clean === 0 && validationStats.warning === 0} 
              className="btn-primary disabled:opacity-50"
            >
              {validationStats.error > 0 ? `Import ${validationStats.clean + validationStats.warning} Valid Records (Skip ${validationStats.error} Errors)` : 'Start Import'}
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

                  {importResult.summary && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8 max-w-2xl mx-auto">
                      <div className="p-4 bg-success-bg/20 border border-success-border rounded-xl">
                        <p className="text-label text-success-fg font-bold mb-2">Highest Attendance</p>
                        <div className="space-y-2">
                          {importResult.summary.highest.map((s, i) => (
                            <div key={i} className="flex justify-between items-center">
                              <span className="text-body font-medium text-primary">{s.name}</span>
                              <span className="pill-success text-micro">{s.count} sessions</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="p-4 bg-danger-bg/20 border border-danger-border rounded-xl">
                        <p className="text-label text-danger-fg font-bold mb-2">Lowest Attendance</p>
                        <div className="space-y-2">
                          {importResult.summary.lowest.map((s, i) => (
                            <div key={i} className="flex justify-between items-center">
                              <span className="text-body font-medium text-primary">{s.name}</span>
                              <span className="pill-danger text-micro">{s.count} sessions</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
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
