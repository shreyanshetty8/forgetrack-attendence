import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Users, Plus, Search, UserPlus, X, Check } from 'lucide-react';

export const ManageStudents = () => {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  
  // New Student Form State
  const [newStudent, setNewStudent] = useState({
    name: '',
    usn: '',
    branch_code: 'CS',
    email: '',
    admission_number: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchStudents();
  }, []);

  const fetchStudents = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .order('name');
    
    if (error) {
      console.error('Error fetching students:', error);
    } else {
      setStudents(data || []);
    }
    setLoading(false);
  };

  const handleAddStudent = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const { data, error: insertError } = await supabase
        .from('students')
        .insert([newStudent])
        .select()
        .single();

      if (insertError) throw insertError;

      setStudents(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setShowAddModal(false);
      setNewStudent({ name: '', usn: '', branch_code: 'CS', email: '', admission_number: '' });
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to add student');
    } finally {
      setSaving(false);
    }
  };

  const filteredStudents = students.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    s.usn.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-8 pb-24">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-h1 text-primary">Student Management</h1>
          <p className="text-body text-secondary mt-1">View and manage all students enrolled in the program.</p>
        </div>
        <button 
          onClick={() => setShowAddModal(true)}
          className="btn-primary flex items-center gap-2 self-start md:self-auto"
        >
          <UserPlus size={18} />
          Add Student
        </button>
      </div>

      {/* Stats Ticker */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="card py-6 flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-accent-glow-soft flex items-center justify-center text-accent-glow">
            <Users size={24} />
          </div>
          <div>
            <div className="text-display-sm text-primary leading-tight">{students.length}</div>
            <div className="text-caption text-tertiary uppercase tracking-wider">Total Enrolled</div>
          </div>
        </div>
      </div>

      {/* Search & Table */}
      <div className="card p-0 overflow-hidden">
        <div className="p-6 border-b border-subtle flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative flex-1">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-tertiary" />
            <input 
              type="text" 
              placeholder="Search by name or USN..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input pl-10 w-full"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Name</th>
                <th>USN</th>
                <th>Branch</th>
                <th>Status</th>
                <th>Admission #</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan="5"><div className="h-4 bg-surface-inset rounded w-full"></div></td>
                  </tr>
                ))
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-12 text-secondary">
                    No students found matching your search.
                  </td>
                </tr>
              ) : (
                filteredStudents.map(student => (
                  <tr key={student.id}>
                    <td>
                      <div className="text-body font-medium text-primary">{student.name}</div>
                      <div className="text-caption text-tertiary">{student.email}</div>
                    </td>
                    <td className="font-mono text-body-sm text-secondary">{student.usn}</td>
                    <td><span className="pill bg-surface-raised border-subtle text-secondary">{student.branch_code}</span></td>
                    <td>
                      <span className={`flex items-center gap-1.5 text-body-sm ${student.is_active ? 'text-success-fg' : 'text-danger-fg'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${student.is_active ? 'bg-success-fg' : 'bg-danger-fg'}`}></div>
                        {student.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-body-sm text-tertiary">{student.admission_number || 'N/A'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Student Modal */}
      {showAddModal && (
        <div className="modal-overlay z-50 flex items-center justify-center p-4">
          <div className="modal max-w-md w-full">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-h2 text-primary">Add New Student</h2>
              <button onClick={() => setShowAddModal(false)} className="text-tertiary hover:text-primary transition-colors">
                <X size={24} />
              </button>
            </div>

            <form onSubmit={handleAddStudent} className="space-y-4">
              <div>
                <label className="block text-label text-tertiary mb-2 uppercase tracking-wider">Full Name</label>
                <input 
                  required 
                  type="text" 
                  value={newStudent.name}
                  onChange={e => setNewStudent({...newStudent, name: e.target.value})}
                  className="input w-full"
                  placeholder="e.g. Rahul Sharma"
                />
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-label text-tertiary mb-2 uppercase tracking-wider">USN</label>
                  <input 
                    required 
                    type="text" 
                    value={newStudent.usn}
                    onChange={e => setNewStudent({...newStudent, usn: e.target.value})}
                    className="input w-full font-mono"
                    placeholder="4SH24CS000"
                  />
                </div>
                <div className="w-1/3">
                  <label className="block text-label text-tertiary mb-2 uppercase tracking-wider">Branch</label>
                  <select 
                    value={newStudent.branch_code}
                    onChange={e => setNewStudent({...newStudent, branch_code: e.target.value})}
                    className="input w-full"
                  >
                    <option value="CS">CS</option>
                    <option value="AI">AI</option>
                    <option value="IS">IS</option>
                    <option value="EC">EC</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-label text-tertiary mb-2 uppercase tracking-wider">Email Address (Optional)</label>
                <input 
                  type="email" 
                  value={newStudent.email}
                  onChange={e => setNewStudent({...newStudent, email: e.target.value})}
                  className="input w-full"
                  placeholder="student@example.com"
                />
              </div>

              <div>
                <label className="block text-label text-tertiary mb-2 uppercase tracking-wider">Admission Number</label>
                <input 
                  type="text" 
                  value={newStudent.admission_number}
                  onChange={e => setNewStudent({...newStudent, admission_number: e.target.value})}
                  className="input w-full"
                  placeholder="e.g. ADM/2024/001"
                />
              </div>

              {error && (
                <div className="p-3 bg-danger-bg border border-danger-border rounded-lg text-danger-fg text-body-sm">
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-6 border-t border-subtle mt-6">
                <button 
                  type="button" 
                  onClick={() => setShowAddModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={saving}
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  {saving ? 'Adding...' : <><Check size={18} /> Add Student</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
