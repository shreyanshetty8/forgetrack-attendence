import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Search, Plus, ExternalLink, Presentation, Video, FileText, Link as LinkIcon, X } from 'lucide-react';

const TypeIcon = ({ type }) => {
  switch (type) {
    case 'slides': return <Presentation size={16} />;
    case 'recording': return <Video size={16} />;
    case 'document': return <FileText size={16} />;
    default: return <LinkIcon size={16} />;
  }
};

export const MaterialsLibrary = ({ readOnly = false }) => {
  const [sessionsWithMaterials, setSessionsWithMaterials] = useState([]);
  const [months, setMonths] = useState([]);
  const [filterMonth, setFilterMonth] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [allSessions, setAllSessions] = useState([]);
  
  // Form State
  const [sessionId, setSessionId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('slides');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchMaterials = async () => {
    setLoading(true);
    try {
      // Get all sessions that have materials
      const { data: sessData } = await supabase
        .from('sessions')
        .select('*, materials(*)')
        .order('date', { ascending: false });

      if (sessData) {
        // Only keep sessions that have at least one material
        const withMaterials = sessData.filter(s => s.materials && s.materials.length > 0);
        setSessionsWithMaterials(withMaterials);

        // Extract unique months for filter
        const uniqueMonths = [...new Set(sessData.map(s => s.month_number))].sort((a, b) => b - a);
        setMonths(uniqueMonths);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMaterials();
  }, []);

  const openAddModal = async () => {
    setShowModal(true);
    // Fetch all sessions for dropdown
    if (allSessions.length === 0) {
      const { data } = await supabase.from('sessions').select('id, topic, date').order('date', { ascending: false });
      setAllSessions(data || []);
      if (data && data.length > 0) setSessionId(data[0].id.toString());
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // Validate URL simple
      new URL(url); // Will throw if invalid

      const { error } = await supabase.from('materials').insert({
        session_id: parseInt(sessionId),
        title,
        type,
        url,
        description: description || null
      });

      if (error) throw error;
      
      setShowModal(false);
      // Reset form
      setTitle(''); setUrl(''); setDescription(''); setType('slides');
      
      // Refresh data optimistically or fully
      fetchMaterials();
    } catch (err) {
      console.error(err);
      alert('Failed to save material. Check if URL is valid.');
    } finally {
      setSaving(false);
    }
  };

  // Filtering
  const filteredSessions = sessionsWithMaterials.filter(s => {
    if (filterMonth !== 'all' && s.month_number !== parseInt(filterMonth)) return false;
    
    if (search.trim() !== '') {
      const q = search.toLowerCase();
      const topicMatch = s.topic.toLowerCase().includes(q);
      const materialMatch = s.materials.some(m => m.title.toLowerCase().includes(q));
      if (!topicMatch && !materialMatch) return false;
    }
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <h1 className="text-h1 text-primary">Class Materials</h1>
          <p className="text-body text-secondary mt-1">Resources, slides, and recordings from past sessions.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-tertiary" />
            <input 
              type="text" 
              placeholder="Search topics..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="input pl-9 w-full md:w-64 bg-surface"
            />
          </div>
          <select 
            value={filterMonth} 
            onChange={e => setFilterMonth(e.target.value)}
            className="input bg-surface cursor-pointer"
          >
            <option value="all">All Months</option>
            {months.map(m => (
              <option key={m} value={m}>Month {m}</option>
            ))}
          </select>
          {!readOnly && (
            <button onClick={openAddModal} className="btn-primary flex items-center gap-2">
              <Plus size={16} /> Add Material
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
          <div className="card h-48" /><div className="card h-48" /><div className="card h-48" />
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="card h-64 flex flex-col items-center justify-center border-dashed border-2 bg-transparent border-subtle">
          <p className="text-tertiary text-body mb-4">No materials found for the current filters.</p>
          {(search || filterMonth !== 'all') ? (
            <button onClick={() => { setSearch(''); setFilterMonth('all'); }} className="btn-secondary">Clear Filters</button>
          ) : !readOnly && (
            <button onClick={openAddModal} className="btn-primary">Add First Material</button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSessions.map(sess => (
            <div key={sess.id} className="card flex flex-col h-full hover:bg-surface-raised transition-colors group">
              <div className="text-caption font-mono text-tertiary mb-2">{sess.date}</div>
              <h3 className="text-h3 text-primary mb-6 flex-1">{sess.topic}</h3>
              
              <div className="space-y-3 pt-4 border-t border-subtle">
                {sess.materials.map(mat => (
                  <a 
                    key={mat.id} 
                    href={mat.url} 
                    target="_blank" 
                    rel="noreferrer"
                    className="flex items-center gap-3 p-2 -mx-2 rounded-lg hover:bg-surface-inset text-secondary hover:text-primary transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-surface border border-subtle flex items-center justify-center shrink-0 group-hover:border-accent-glow transition-colors">
                      <TypeIcon type={mat.type} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-body-sm font-medium truncate">{mat.title}</div>
                      {mat.description && <div className="text-caption text-tertiary truncate">{mat.description}</div>}
                    </div>
                    <ExternalLink size={14} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Material Modal */}
      {!readOnly && showModal && (
        <div className="modal-overlay z-50 flex items-center justify-center p-4">
          <div className="modal">
            <div className="flex justify-between items-center mb-6 border-b border-subtle pb-4">
              <h2 className="text-h2 text-primary">Add Material</h2>
              <button onClick={() => setShowModal(false)} className="text-tertiary hover:text-primary">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-label text-tertiary mb-2">SESSION</label>
                <select value={sessionId} onChange={e => setSessionId(e.target.value)} className="input w-full" required>
                  <option value="" disabled>Select a session</option>
                  {allSessions.map(s => (
                    <option key={s.id} value={s.id}>{s.date} - {s.topic}</option>
                  ))}
                </select>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-label text-tertiary mb-2">TITLE</label>
                  <input type="text" required value={title} onChange={e => setTitle(e.target.value)} className="input w-full" placeholder="e.g. Slide Deck" />
                </div>
                <div>
                  <label className="block text-label text-tertiary mb-2">TYPE</label>
                  <select value={type} onChange={e => setType(e.target.value)} className="input w-full">
                    <option value="slides">Slides</option>
                    <option value="recording">Recording</option>
                    <option value="document">Document</option>
                    <option value="link">Link</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-label text-tertiary mb-2">URL</label>
                <input type="url" required value={url} onChange={e => setUrl(e.target.value)} className="input w-full" placeholder="https://" />
              </div>

              <div>
                <label className="block text-label text-tertiary mb-2">DESCRIPTION (OPTIONAL)</label>
                <textarea 
                  value={description} 
                  onChange={e => setDescription(e.target.value)} 
                  className="input w-full h-24 py-3 resize-none" 
                  placeholder="Additional notes..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-subtle">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving || !sessionId || !title || !url} className="btn-primary">
                  {saving ? 'Saving...' : 'Add Material'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
