import { useState, useEffect, useMemo } from 'react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, googleProvider, db, ADMIN_EMAIL } from './firebase';

const STATUS_STYLES = {
  '아이디어': 'bg-sky-50 text-blue-600 border-sky-200',
  '초고 작성 중': 'bg-blue-50 text-blue-800 border-blue-200',
  '검토 완료': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const VISIBILITY_LABELS = {
  public: { label: '전체 공개', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  lab: { label: '연구실 전용', style: 'bg-sky-50 text-sky-700 border-sky-200' },
  private: { label: '비공개', style: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const TOPIC_STAGES = ['자료수집', '분석', '초고 작성', '투고/수정', '게재 완료'];

const STAGE_STYLES = {
  '자료수집': 'bg-slate-100 text-slate-700 border-slate-300',
  '분석': 'bg-sky-50 text-sky-800 border-sky-200',
  '초고 작성': 'bg-blue-50 text-blue-800 border-blue-200',
  '투고/수정': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  '게재 완료': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export default function App() {
  const [activeTab, setActiveTab] = useState('topics'); // 'topics' | 'archive' | 'class' | 'ideas'
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const isAdmin = Boolean(user && user.email === ADMIN_EMAIL);
  const isLabMember = Boolean(user);

  const canView = (item) => {
    const v = item.visibility || 'public';
    if (v === 'public') return true;
    if (v === 'lab') return isAdmin || isLabMember;
    if (v === 'private') return isAdmin;
    return false;
  };

  // 연구주제 통합 관리 상태 (Firestore)
  const [topics, setTopics] = useState([]);
  const [showTopicForm, setShowTopicForm] = useState(false);
  const [editingTopicId, setEditingTopicId] = useState(null);
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [showApiKeyInput, setShowApiKeyInput] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiSourceType, setAiSourceType] = useState('topic'); // 'topic' | 'archive'
  const [aiSourceId, setAiSourceId] = useState('');
  const [aiIdeaLoading, setAiIdeaLoading] = useState(false);
  const [aiIdeaError, setAiIdeaError] = useState('');
  const [aiGeneratedIdea, setAiGeneratedIdea] = useState(null); // { title, content, tags }
  const [copiedId, setCopiedId] = useState('');
  const [aiCompareLoading, setAiCompareLoading] = useState(false);
  const [aiCompareResult, setAiCompareResult] = useState('');
  const [aiCompareError, setAiCompareError] = useState('');
  const [topicForm, setTopicForm] = useState({
    title: '',
    stage: '자료수집',
    progress: 20,
    visibility: 'private',
    paperStatus: '',
    nextTask: '',
    tags: '',
  });

  // 연구 자료 상태 (Firestore)
  const [archives, setArchives] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('전체');
  const [showArchiveForm, setShowArchiveForm] = useState(false);
  const [newArchive, setNewArchive] = useState({
    title: '',
    author: '',
    year: '2026',
    summary: '',
    tags: '',
    link: '',
    linkLabel: '외부 자료 열기',
    visibility: 'public',
    journal: '',
    quote: '',
    topicId: '',
  });

  // 수업자료 상태 (Firestore)
  const [classMaterials, setClassMaterials] = useState([]);
  const [classSearchQuery, setClassSearchQuery] = useState('');
  const [selectedClassTag, setSelectedClassTag] = useState('전체');
  const [showClassForm, setShowClassForm] = useState(false);
  const [newClassMaterial, setNewClassMaterial] = useState({
    title: '',
    course: '',
    week: '',
    summary: '',
    tags: '',
    link: '',
    linkLabel: '수업자료 열기',
    visibility: 'public',
  });

  // 아이디어/초고 상태 (Firestore)
  const [ideas, setIdeas] = useState([]);
  const [editingIdeaId, setEditingIdeaId] = useState(null);
  const [ideaForm, setIdeaForm] = useState({
    title: '',
    status: '아이디어',
    tags: '',
    content: '',
    visibility: 'private',
    topicId: '',
  });
  const [showIdeaForm, setShowIdeaForm] = useState(false);

  // Auth 상태 구독
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Firestore 실시간 구독: 연구주제 통합 관리
  useEffect(() => {
    const q = query(collection(db, 'topics'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setTopics(items);
      },
      (err) => {
        console.error('연구주제 불러오기 오류:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Firestore 실시간 구독: 연구 자료
  useEffect(() => {
    const q = query(collection(db, 'archives'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setArchives(items);
      },
      (err) => {
        console.error('연구 자료 불러오기 오류:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Firestore 실시간 구독: 수업자료
  useEffect(() => {
    const q = query(collection(db, 'classMaterials'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setClassMaterials(items);
      },
      (err) => {
        console.error('수업자료 불러오기 오류:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Firestore 실시간 구독: 아이디어/초고
  useEffect(() => {
    const q = query(collection(db, 'ideas'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setIdeas(items);
      },
      (err) => {
        console.error('아이디어 불러오기 오류:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('로그인 오류:', err);
      alert('Google 로그인 중 오류가 발생했습니다. 승인된 도메인 설정을 확인해 주세요.');
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setShowTopicForm(false);
      setShowArchiveForm(false);
      setShowClassForm(false);
      setShowIdeaForm(false);
    } catch (err) {
      console.error('로그아웃 오류:', err);
    }
  };

  const visibleTopics = useMemo(() => topics.filter(canView), [topics, user]);
  const visibleIdeas = useMemo(() => ideas.filter(canView), [ideas, user]);

  const handleOpenNewTopic = () => {
    if (!isAdmin) return;
    setEditingTopicId(null);
    setTopicForm({
      title: '',
      stage: '자료수집',
      progress: 20,
      visibility: 'private',
      paperStatus: '',
      nextTask: '',
      tags: '',
    });
    setShowTopicForm(true);
  };

  const handleEditTopic = (topic) => {
    if (!isAdmin) return;
    setEditingTopicId(topic.id);
    setTopicForm({
      title: topic.title || '',
      stage: topic.stage || '자료수집',
      progress: Number(topic.progress ?? 20),
      visibility: topic.visibility || 'private',
      paperStatus: topic.paperStatus || '',
      nextTask: topic.nextTask || '',
      tags: (topic.tags || []).join(', '),
    });
    setShowTopicForm(true);
  };

  const handleSaveTopic = async (e) => {
    e.preventDefault();
    if (!isAdmin || !topicForm.title.trim()) return;
    const parsedTags = topicForm.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const today = new Date().toISOString().slice(0, 10);

    try {
      if (editingTopicId) {
        await updateDoc(doc(db, 'topics', editingTopicId), {
          title: topicForm.title.trim(),
          stage: topicForm.stage,
          progress: Number(topicForm.progress),
          visibility: topicForm.visibility,
          paperStatus: topicForm.paperStatus.trim(),
          nextTask: topicForm.nextTask.trim(),
          tags: parsedTags,
          updatedAt: today,
        });
      } else {
        await addDoc(collection(db, 'topics'), {
          title: topicForm.title.trim(),
          stage: topicForm.stage,
          progress: Number(topicForm.progress),
          visibility: topicForm.visibility,
          paperStatus: topicForm.paperStatus.trim(),
          nextTask: topicForm.nextTask.trim(),
          tags: parsedTags,
          updatedAt: today,
          createdAt: serverTimestamp(),
        });
      }
      setShowTopicForm(false);
      setEditingTopicId(null);
    } catch (err) {
      console.error('연구주제 저장 오류:', err);
      alert('저장 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleDeleteTopic = async (id) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'topics', id));
    } catch (err) {
      console.error('연구주제 삭제 오류:', err);
      alert('삭제 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleSaveApiKey = (val) => {
    setGeminiApiKey(val);
    localStorage.setItem('gemini_api_key', val.trim());
  };

  const handleClearApiKey = () => {
    setGeminiApiKey('');
    localStorage.removeItem('gemini_api_key');
  };

  const formatGeminiError = (status, message) => {
    if (status === 400 || status === 401 || status === 403) {
      return `API 키가 올바르지 않거나 권한이 없습니다 (오류 코드: ${status}). 키를 다시 확인해 주세요.`;
    }
    if (status === 429) {
      return '요청 한도(무료 사용량)를 초과했습니다 (429). 잠시 후 다시 시도해 주세요.';
    }
    if (status >= 500) {
      return `Google AI 서버에 일시적인 오류가 발생했습니다 (${status}). 잠시 후 다시 시도해 주세요.`;
    }
    return message || 'AI 요청 중 알 수 없는 오류가 발생했습니다.';
  };

  const handleGenerateIdeaWithAI = async () => {
    if (!isAdmin || aiIdeaLoading) return;
    if (!geminiApiKey.trim()) {
      setShowApiKeyInput(true);
      setAiIdeaError('Gemini API 키가 입력되지 않았습니다. 먼저 API 키를 입력해 주세요.');
      return;
    }

    let contextText = '';
    if (aiSourceType === 'topic' && aiSourceId) {
      const found = topics.find((t) => t.id === aiSourceId);
      if (found) {
        contextText = `선택한 연구주제: ${found.title}\n진행단계: ${found.stage}\n논문현황: ${found.paperStatus || '없음'}\n다음 할 일: ${found.nextTask || '없음'}`;
      }
    } else if (aiSourceType === 'archive' && aiSourceId) {
      const found = archives.find((a) => a.id === aiSourceId);
      if (found) {
        contextText = `선택한 연구자료: ${found.title}\n저자: ${found.author}\n요약: ${found.summary || '없음'}\n태그: ${(found.tags || []).join(', ')}`;
      }
    }

    if (!contextText) {
      contextText = '영어학 연구실의 최신 연구 흐름(통사론, 의미론, 코퍼스, 영어교육 등)에 맞는 새로운 논문/강의안 아이디어';
    }

    setAiIdeaLoading(true);
    setAiIdeaError('');
    setAiGeneratedIdea(null);

    const prompt = `당신은 영어학 교수님의 연구 조교입니다. 아래 맥락을 바탕으로 새로운 콘텐츠 아이디어 또는 논문/강의안 초고를 작성해 주세요.
반드시 아래 JSON 형식으로만 응답하세요 (마크다운 코드블록 없이 순수 JSON만 출력):
{"title": "제목", "tags": ["태그1", "태그2"], "content": "구체적인 초고 및 아이디어 본문 (3~5문단)"}

맥락:
${contextText}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
          geminiApiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(formatGeminiError(res.status, data?.error?.message));
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = rawText.replace(/```json|```/g, '').trim();
      let parsed;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = {
          title: 'AI 생성 연구 아이디어 초고',
          tags: ['AI생성', '영어학'],
          content: rawText,
        };
      }
      setAiGeneratedIdea({
        title: parsed.title || 'AI 생성 연구 아이디어 초고',
        tags: Array.isArray(parsed.tags) ? parsed.tags : ['AI생성'],
        content: parsed.content || rawText,
      });
    } catch (err) {
      if (err.name === 'TypeError') {
        setAiIdeaError('네트워크 연결에 문제가 있습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
      } else {
        setAiIdeaError(err.message || 'AI 초고 생성 중 오류가 발생했습니다.');
      }
    } finally {
      setAiIdeaLoading(false);
    }
  };

  const handleSaveGeneratedIdeaToFirestore = async () => {
    if (!isAdmin || !aiGeneratedIdea) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      await addDoc(collection(db, 'ideas'), {
        title: aiGeneratedIdea.title,
        status: '아이디어',
        tags: aiGeneratedIdea.tags,
        content: aiGeneratedIdea.content,
        visibility: 'private',
        updatedAt: today,
        createdAt: serverTimestamp(),
      });
      setAiGeneratedIdea(null);
      alert('AI가 생성한 초고가 Firestore에 저장되었습니다!');
    } catch (err) {
      console.error('AI 초고 저장 오류:', err);
      alert('Firestore 저장 중 오류가 발생했습니다.');
    }
  };

  const handleAnalyzeWithAI = async () => {
    if (!isAdmin) return;
    if (!geminiApiKey.trim()) {
      setShowApiKeyInput(true);
      setAiError('먼저 Gemini API 키를 입력해 주세요.');
      return;
    }

    setAiLoading(true);
    setAiError('');
    setAiResult('');

    const summaryPayload = {
      topics: topics.map((t) => ({
        title: t.title,
        stage: t.stage,
        progress: t.progress,
        paperStatus: t.paperStatus,
        nextTask: t.nextTask,
      })),
      archives: archives.slice(0, 15).map((a) => ({
        title: a.title,
        tags: a.tags,
        summary: a.summary,
      })),
      ideas: ideas.slice(0, 15).map((i) => ({
        title: i.title,
        status: i.status,
        content: i.content,
      })),
    };

    const prompt = `당신은 영어학 연구실의 전속 연구 조교 AI입니다. 아래 연구실의 현재 연구주제, 축적된 연구 자료, 아이디어 노트를 분석하여 한국어로 간결하고 실용적인 보고서를 작성해 주세요.

1. **현재 연구 진행상황 종합 진단** (2~3문장)
2. **우선 처리할 후속 연구 업무 (To-Do) 3~5가지** (구체적 실행 항목)
3. **기존 자료와 아이디어를 연결한 새로운 논문/강의안 제안 2가지**

데이터:
${JSON.stringify(summaryPayload, null, 2)}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
          geminiApiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Gemini API 호출에 실패했습니다.');
      }

      const text =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ||
        '분석 결과를 생성하지 못했습니다.';
      setAiResult(text);
    } catch (err) {
      console.error('AI 분석 오류:', err);
      setAiError(err.message || 'AI 분석 중 오류가 발생했습니다.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyCitation = (item, format) => {
    const author = item.author || 'Unknown';
    const year = item.year || 'n.d.';
    const title = item.title || 'Untitled';
    const journal = item.journal || 'Unpublished manuscript';
    const text =
      format === 'apa'
        ? `${author} (${year}). ${title}. ${journal}. ${item.link || ''}`.trim()
        : `@article{${item.id},\n  author = {${author}},\n  title = {${title}},\n  journal = {${journal}},\n  year = {${year}}\n}`;
    navigator.clipboard?.writeText(text);
    setCopiedId(`${item.id}-${format}`);
    setTimeout(() => setCopiedId(''), 1800);
  };

  const handleToggleTopicSection = async (topic, sectionKey) => {
    if (!isAdmin) return;
    const current = topic.sections || {};
    const updated = { ...current, [sectionKey]: !current[sectionKey] };
    try {
      await updateDoc(doc(db, 'topics', topic.id), { sections: updated });
    } catch (err) {
      console.error('섹션 체크리스트 저장 오류:', err);
    }
  };

  const handleCompareArchivesWithAI = async () => {
    if (!isAdmin || aiCompareLoading) return;
    if (!geminiApiKey.trim()) {
      setShowApiKeyInput(true);
      setAiCompareError('먼저 Gemini API 키를 입력해 주세요.');
      return;
    }
    if (filteredArchives.length === 0) {
      setAiCompareError('비교할 연구 자료가 없습니다.');
      return;
    }
    setAiCompareLoading(true);
    setAiCompareError('');
    setAiCompareResult('');

    const payload = filteredArchives.slice(0, 10).map((a) => ({
      title: a.title,
      author: a.author,
      year: a.year,
      summary: a.summary,
      quote: a.quote || '',
    }));

    const prompt = `당신은 영어학 문헌연구 전문가입니다. 아래 연구 자료들을 비교 분석하여 한국어로 깔끔한 비교 요약(각 문헌별 핵심 주장·방법론·우리 연구에의 시사점)을 작성해 주세요.\n\n자료:\n${JSON.stringify(payload, null, 2)}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
          geminiApiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(formatGeminiError(res.status, data?.error?.message));
      }
      setAiCompareResult(
        data?.candidates?.[0]?.content?.parts?.[0]?.text || '비교 결과를 생성하지 못했습니다.'
      );
    } catch (err) {
      setAiCompareError(err.message || 'AI 문헌 비교 중 오류가 발생했습니다.');
    } finally {
      setAiCompareLoading(false);
    }
  };

  const allTags = useMemo(() => {
    const tagSet = new Set();
    archives.forEach((item) => (item.tags || []).forEach((t) => tagSet.add(t)));
    return ['전체', ...Array.from(tagSet)];
  }, [archives]);

  const filteredArchives = useMemo(() => {
    return archives.filter((item) => {
      if (!canView(item)) return false;
      const tags = item.tags || [];
      const matchesTag = selectedTag === '전체' || tags.includes(selectedTag);
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        (item.title || '').toLowerCase().includes(q) ||
        (item.summary || '').toLowerCase().includes(q) ||
        (item.author || '').toLowerCase().includes(q) ||
        tags.some((t) => t.toLowerCase().includes(q));
      return matchesTag && matchesQuery;
    });
  }, [archives, selectedTag, searchQuery]);

  const handleAddArchive = async (e) => {
    e.preventDefault();
    if (!isAdmin || !newArchive.title.trim()) return;
    try {
      await addDoc(collection(db, 'archives'), {
        title: newArchive.title.trim(),
        author: newArchive.author.trim() || '연구실',
        year: newArchive.year.trim() || '2026',
        summary: newArchive.summary.trim(),
        tags: newArchive.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        link: newArchive.link.trim() || 'https://scholar.google.com',
        linkLabel: newArchive.linkLabel.trim() || '외부 자료 열기',
        visibility: newArchive.visibility || 'public',
        journal: newArchive.journal.trim(),
        quote: newArchive.quote.trim(),
        topicId: newArchive.topicId || '',
        createdAt: serverTimestamp(),
      });
      setNewArchive({
        title: '',
        author: '',
        year: '2026',
        summary: '',
        tags: '',
        link: '',
        linkLabel: '외부 자료 열기',
        visibility: 'public',
        journal: '',
        quote: '',
        topicId: '',
      });
      setShowTopicForm(false);
      setShowArchiveForm(false);
    } catch (err) {
      console.error('연구 자료 저장 오류:', err);
      alert('저장 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleDeleteArchive = async (id) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'archives', id));
    } catch (err) {
      console.error('연구 자료 삭제 오류:', err);
      alert('삭제 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const allClassTags = useMemo(() => {
    const tagSet = new Set();
    classMaterials.forEach((item) => (item.tags || []).forEach((t) => tagSet.add(t)));
    return ['전체', ...Array.from(tagSet)];
  }, [classMaterials]);

  const filteredClassMaterials = useMemo(() => {
    return classMaterials.filter((item) => {
      if (!canView(item)) return false;
      const tags = item.tags || [];
      const matchesTag = selectedClassTag === '전체' || tags.includes(selectedClassTag);
      const q = classSearchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        (item.title || '').toLowerCase().includes(q) ||
        (item.summary || '').toLowerCase().includes(q) ||
        (item.course || '').toLowerCase().includes(q) ||
        tags.some((t) => t.toLowerCase().includes(q));
      return matchesTag && matchesQuery;
    });
  }, [classMaterials, selectedClassTag, classSearchQuery]);

  const handleAddClassMaterial = async (e) => {
    e.preventDefault();
    if (!isAdmin || !newClassMaterial.title.trim()) return;
    try {
      await addDoc(collection(db, 'classMaterials'), {
        title: newClassMaterial.title.trim(),
        course: newClassMaterial.course.trim() || '영어학 강의',
        week: newClassMaterial.week.trim() || '',
        summary: newClassMaterial.summary.trim(),
        tags: newClassMaterial.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        link: newClassMaterial.link.trim() || 'https://scholar.google.com',
        linkLabel: newClassMaterial.linkLabel.trim() || '수업자료 열기',
        visibility: newClassMaterial.visibility || 'public',
        createdAt: serverTimestamp(),
      });
      setNewClassMaterial({
        title: '',
        course: '',
        week: '',
        summary: '',
        tags: '',
        link: '',
        linkLabel: '수업자료 열기',
      });
      setShowClassForm(false);
    } catch (err) {
      console.error('수업자료 저장 오류:', err);
      alert('저장 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleDeleteClassMaterial = async (id) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'classMaterials', id));
    } catch (err) {
      console.error('수업자료 삭제 오류:', err);
      alert('삭제 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleOpenNewIdea = () => {
    if (!isAdmin) return;
    setEditingIdeaId(null);
    setIdeaForm({ title: '', status: '아이디어', tags: '', content: '' });
    setShowIdeaForm(true);
  };

  const handleEditIdea = (idea) => {
    if (!isAdmin) return;
    setEditingIdeaId(idea.id);
    setIdeaForm({
      title: idea.title || '',
      status: idea.status || '아이디어',
      tags: (idea.tags || []).join(', '),
      content: idea.content || '',
    });
    setShowIdeaForm(true);
  };

  const handleSaveIdea = async (e) => {
    e.preventDefault();
    if (!isAdmin || !ideaForm.title.trim()) return;
    const parsedTags = ideaForm.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const today = new Date().toISOString().slice(0, 10);

    try {
      if (editingIdeaId) {
        await updateDoc(doc(db, 'ideas', editingIdeaId), {
          title: ideaForm.title.trim(),
          status: ideaForm.status,
          tags: parsedTags,
          content: ideaForm.content.trim(),
          updatedAt: today,
        });
      } else {
        await addDoc(collection(db, 'ideas'), {
          title: ideaForm.title.trim(),
          status: ideaForm.status,
          tags: parsedTags,
          content: ideaForm.content.trim(),
          updatedAt: today,
          createdAt: serverTimestamp(),
        });
      }
      setShowIdeaForm(false);
      setEditingIdeaId(null);
    } catch (err) {
      console.error('아이디어 저장 오류:', err);
      alert('저장 권한이 없거나 오류가 발생했습니다.');
    }
  };

  const handleDeleteIdea = async (id) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'ideas', id));
    } catch (err) {
      console.error('아이디어 삭제 오류:', err);
      alert('삭제 권한이 없거나 오류가 발생했습니다.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-sky-50/50 text-slate-900">
      {/* 상단 헤더 */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-blue-600">
              English Linguistics Research Lab
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              영어학 연구·수업자료 아카이브 &amp; 아이디어 노트
            </h1>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            {authLoading ? (
              <span className="text-xs text-slate-400">로그인 확인 중...</span>
            ) : user ? (
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    isAdmin
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isAdmin ? 'bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  {isAdmin ? '관리자' : '열람자'} ({user.email})
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  로그아웃
                </button>
              </div>
            ) : activeTab === 'class' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={classSearchQuery}
                  onChange={(e) => setClassSearchQuery(e.target.value)}
                  placeholder="수업자료 제목, 과목명, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                >
                  {showClassForm ? '입력 닫기' : '+ 새 수업자료 등록'}
                </button>
              )}
            </div>

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allClassTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedClassTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedClassTag === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* 관리자 전용: 새 수업자료 등록 폼 */}
            {isAdmin && showClassForm && (
              <form
                onSubmit={handleAddClassMaterial}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  새 수업자료 등록
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="수업자료 제목 *"
                    value={newClassMaterial.title}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-sky-50/500">
                        <span className="font-medium text-slate-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                      {item.quote && (
                        <blockquote className="text-xs text-slate-700 bg-sky-50/70 border-l-3 border-blue-500 pl-3 py-2 rounded-r">
                          “{item.quote}”
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-900"
                      >
                        {item.linkLabel || '수업자료 열기'} ↗
                      </a>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClassMaterial(item.id)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
              <button
                type="button"
                onClick={handleLogin}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Google 로그인 (관리자용)
              </button>
            )}
          </div>
        </div>

        {/* 내비게이션 탭 */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-wrap gap-4 sm:gap-6 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveTab('topics')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'topics'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            연구주제 통합 관리 ({visibleTopics.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('archive')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'archive'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-sky-50/500 hover:text-slate-800'
            }`}
          >
            연구 자료 아카이브 ({archives.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('class')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'class'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-sky-50/500 hover:text-slate-800'
            }`}
          >
            수업자료 아카이브 ({classMaterials.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ideas')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'ideas'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-sky-50/500 hover:text-slate-800'
            }`}
          >
            콘텐츠 아이디어 &amp; 초고 ({ideas.length})
          </button>
        </div>
      </header>

      {/* 메인 콘텐츠 */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'topics' ? (
          <section className="space-y-6">
            {/* 상단 요약 대시보드 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">전체 연구주제</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {visibleTopics.length}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">진행 중 (초고/투고)</p>
                <p className="text-2xl font-bold text-blue-600 mt-1">
                  {
                    visibleTopics.filter(
                      (t) => t.stage === '초고 작성' || t.stage === '투고/수정'
                    ).length
                  }
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">게재 완료</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">
                  {visibleTopics.filter((t) => t.stage === '게재 완료').length}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">평균 진행률</p>
                <p className="text-2xl font-bold text-sky-700 mt-1">
                  {visibleTopics.length > 0
                    ? Math.round(
                        visibleTopics.reduce((acc, t) => acc + Number(t.progress || 0), 0) /
                          visibleTopics.length
                      )
                    : 0}
                  %
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  연구주제별 진행현황 &amp; 논문 작성 통합 관리
                </h2>
                <p className="text-sm text-slate-500">
                  각 연구주제의 단계, 진행률, 논문 작성 현황과 다음 할 일을 한눈에 관리합니다.
                </p>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setShowApiKeyInput(!showApiKeyInput)}
                    className="px-3 py-2.5 bg-white text-slate-700 border border-slate-300 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    {geminiApiKey ? '🔑 API 키 변경' : '🔑 Gemini API 키 설정'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAnalyzeWithAI}
                    disabled={aiLoading}
                    className="px-3.5 py-2.5 bg-sky-700 text-white text-sm font-medium rounded-lg hover:bg-sky-800 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {aiLoading ? 'AI 분석 중...' : '✨ AI 연구 분석'}
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenNewTopic}
                    className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    + 새 연구주제 등록
                  </button>
                </div>
              )}
            </div>

            {/* 관리자 전용: Gemini API 키 입력 및 AI 분석 결과 */}
            {isAdmin && showApiKeyInput && (
              <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Google Gemini API 키 (현재 브라우저에만 안전하게 저장됩니다)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowApiKeyInput(false)}
                    className="text-xs text-slate-400 hover:text-slate-700"
                  >
                    닫기
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    placeholder="AIzaSy... 형태의 Gemini API 키를 입력하세요"
                    value={geminiApiKey}
                    onChange={(e) => handleSaveApiKey(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  {geminiApiKey && (
                    <button
                      type="button"
                      onClick={handleClearApiKey}
                      className="px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium hover:bg-rose-100 cursor-pointer shrink-0"
                    >
                      키 초기화
                    </button>
                  )}
                </div>
              </div>
            )}

            {isAdmin && aiError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3 rounded-xl">
                {aiError}
              </div>
            )}

            {isAdmin && aiResult && (
              <div className="bg-white border border-sky-200 rounded-xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-blue-800">
                    ✨ AI 연구실 분석 &amp; 후속 업무 제안
                  </h3>
                  <button
                    type="button"
                    onClick={() => setAiResult('')}
                    className="text-xs text-slate-400 hover:text-slate-700"
                  >
                    닫기
                  </button>
                </div>
                <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {aiResult}
                </div>
              </div>
            )}

            {/* 연구주제 작성/수정 폼 */}
            {isAdmin && showTopicForm && (
              <form
                onSubmit={handleSaveTopic}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h3 className="text-base font-bold text-slate-900">
                  {editingTopicId ? '연구주제 수정' : '새 연구주제 등록'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="연구주제명 *"
                    value={topicForm.title}
                    onChange={(e) =>
                      setTopicForm({ ...topicForm, title: e.target.value })
                    }
                    className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <select
                    value={topicForm.stage}
                    onChange={(e) =>
                      setTopicForm({ ...topicForm, stage: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {TOPIC_STAGES.map((st) => (
                      <option key={st} value={st}>
                        단계: {st}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                    <span className="text-slate-500 text-xs shrink-0">
                      진행률 ({topicForm.progress}%)
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={topicForm.progress}
                      onChange={(e) =>
                        setTopicForm({ ...topicForm, progress: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <select
                    value={topicForm.visibility}
                    onChange={(e) =>
                      setTopicForm({ ...topicForm, visibility: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="private">공개 범위: 비공개 (관리자)</option>
                    <option value="lab">공개 범위: 연구실 전용</option>
                    <option value="public">공개 범위: 전체 공개</option>
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="논문 작성 현황 (예: 서론·이론적 배경 1차 탈고, 저널 투고 준비 중)"
                  value={topicForm.paperStatus}
                  onChange={(e) =>
                    setTopicForm({ ...topicForm, paperStatus: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  placeholder="다음 할 일 / 후속 연구 업무 (예: 코퍼스 예문 20건 추가 분석)"
                  value={topicForm.nextTask}
                  onChange={(e) =>
                    setTopicForm({ ...topicForm, nextTask: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  placeholder="태그 (쉼표로 구분: 통사론, 코퍼스)"
                  value={topicForm.tags}
                  onChange={(e) =>
                    setTopicForm({ ...topicForm, tags: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTopicForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    저장하기
                  </button>
                </div>
              </form>
            )}

            {/* 연구주제 목록 */}
            {visibleTopics.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
                열람 가능한 연구주제가 없습니다.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleTopics.map((topic) => {
                  const vis = VISIBILITY_LABELS[topic.visibility || 'public'];
                  return (
                    <article
                      key={topic.id}
                      className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              STAGE_STYLES[topic.stage] ||
                              'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {topic.stage}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium border ${vis.style}`}
                          >
                            {vis.label}
                          </span>
                          <span className="text-xs text-slate-400">
                            수정일: {topic.updatedAt}
                          </span>
                        </div>

                        {isAdmin && (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleEditTopic(topic)}
                              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTopic(topic.id)}
                              className="text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer"
                            >
                              삭제
                            </button>
                          </div>
                        )}
                      </div>

                      <h3 className="text-base sm:text-lg font-bold text-slate-900">
                        {topic.title}
                      </h3>

                      {/* 진행률 바 */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-slate-500">
                          <span>진행률</span>
                          <span className="font-semibold text-blue-700">
                            {topic.progress ?? 0}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all"
                            style={{ width: `${topic.progress ?? 0}%` }}
                          />
                        </div>
                      </div>

                      {topic.paperStatus && (
                        <p className="text-sm text-slate-700">
                          <span className="font-semibold text-slate-900">
                            논문 현황:
                          </span>{' '}
                          {topic.paperStatus}
                        </p>
                      )}

                      {topic.nextTask && (
                        <p className="text-sm text-blue-800 bg-sky-50 px-3 py-2 rounded-lg border border-sky-100">
                          <span className="font-semibold">다음 할 일:</span>{' '}
                          {topic.nextTask}
                        </p>
                      )}

                      {/* Scrivener 벤치마크: 논문 섹션별 작성 체크리스트 */}
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-xs font-semibold text-slate-500 mb-2">
                          논문 섹션 체크리스트
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {['서론', '선행연구/이론', '자료분석', '결론/참고문헌'].map((sec) => {
                            const checked = Boolean(topic.sections?.[sec]);
                            return (
                              <button
                                key={sec}
                                type="button"
                                disabled={!isAdmin}
                                onClick={() => handleToggleTopicSection(topic, sec)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                  checked
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                } ${isAdmin ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}
                              >
                                {checked ? '☑' : '☐'} {sec}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Notion 벤치마크: 연결된 연구자료 & 아이디어 수 */}
                      <div className="flex flex-wrap gap-2 text-xs text-slate-500 pt-1">
                        <span className="px-2 py-0.5 bg-sky-50 text-sky-700 rounded border border-sky-100">
                          📚 연결된 연구자료:{' '}
                          {archives.filter((a) => a.topicId === topic.id).length}건
                        </span>
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded border border-blue-100">
                          💡 연결된 아이디어:{' '}
                          {ideas.filter((i) => i.topicId === topic.id).length}건
                        </span>
                      </div>

                      {(topic.tags || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {topic.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'archive' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="논문 제목, 저자, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCompareArchivesWithAI}
                    disabled={aiCompareLoading}
                    className="px-3.5 py-2.5 bg-sky-700 text-white text-sm font-medium rounded-lg hover:bg-sky-800 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {aiCompareLoading ? '비교 분석 중...' : '📊 AI 문헌 비교표 생성'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowArchiveForm(!showArchiveForm)}
                    className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    {showArchiveForm ? '입력 닫기' : '+ 새 연구 자료 등록'}
                  </button>
                </div>
              )}
            </div>

            {isAdmin && aiCompareError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2.5 rounded-lg">
                {aiCompareError}
              </div>
            )}

            {isAdmin && aiCompareResult && (
              <div className="bg-white border border-sky-200 rounded-xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-blue-800">
                    📊 AI 문헌 비교·요약 분석 (현재 필터 기준)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setAiCompareResult('')}
                    className="text-xs text-slate-400 hover:text-slate-700"
                  >
                    닫기
                  </button>
                </div>
                <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {aiCompareResult}
                </div>
              </div>
            )}

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedTag === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* 관리자 전용: 새 연구 자료 등록 폼 */}
            {isAdmin && showArchiveForm && (
              <form
                onSubmit={handleAddArchive}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  새 연구 자료 등록
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="자료 제목 *"
                    value={newArchive.title}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="저자 / 발표자 (예: 홍길동 교수)"
                    value={newArchive.author}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, author: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="발표 연도 (예: 2026)"
                    value={newArchive.year}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, year: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 모더니즘, 시학)"
                    value={newArchive.tags}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="외부 논문/파일 링크 (https://...)"
                    value={newArchive.link}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, link: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="학술지 / 출판사 (예: Language, Oxford)"
                    value={newArchive.journal}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, journal: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <select
                    value={newArchive.topicId}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, topicId: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">연결할 연구주제 (선택 안 함)</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        주제: {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={2}
                  placeholder="핵심 인용구 / 문헌 메모 (Zotero 스타일)"
                  value={newArchive.quote}
                  onChange={(e) =>
                    setNewArchive({ ...newArchive, quote: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <textarea
                  rows={3}
                  placeholder="연구 요약 및 세미나 참고 사항"
                  value={newArchive.summary}
                  onChange={(e) =>
                    setNewArchive({ ...newArchive, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowArchiveForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    아카이브에 저장
                  </button>
                </div>
              </form>
            )}

            {/* 연구 자료 카드 목록 */}
            {filteredArchives.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 연구 자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : activeTab === 'class' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={classSearchQuery}
                  onChange={(e) => setClassSearchQuery(e.target.value)}
                  placeholder="수업자료 제목, 과목명, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                >
                  {showClassForm ? '입력 닫기' : '+ 새 수업자료 등록'}
                </button>
              )}
            </div>

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allClassTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedClassTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedClassTag === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* 관리자 전용: 새 수업자료 등록 폼 */}
            {isAdmin && showClassForm && (
              <form
                onSubmit={handleAddClassMaterial}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  새 수업자료 등록
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="수업자료 제목 *"
                    value={newClassMaterial.title}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-sky-50/500">
                        <span className="font-medium text-slate-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                      {item.quote && (
                        <blockquote className="text-xs text-slate-700 bg-sky-50/70 border-l-3 border-blue-500 pl-3 py-2 rounded-r">
                          “{item.quote}”
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-900"
                      >
                        {item.linkLabel || '수업자료 열기'} ↗
                      </a>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClassMaterial(item.id)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredArchives.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-sky-50/500">
                        <span className="font-medium text-slate-700">
                          {item.author}
                        </span>
                        <span>{item.year}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                      {item.quote && (
                        <blockquote className="text-xs text-slate-700 bg-sky-50/70 border-l-3 border-blue-500 pl-3 py-2 rounded-r">
                          “{item.quote}”
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-900"
                        >
                          {item.linkLabel || '원문 링크'} ↗
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyCitation(item, 'apa')}
                          className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        >
                          {copiedId === `${item.id}-apa` ? '✓ APA 복사됨' : '📋 APA'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyCitation(item, 'bibtex')}
                          className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        >
                          {copiedId === `${item.id}-bibtex` ? '✓ BibTeX 복사됨' : '📋 BibTeX'}
                        </button>
                      </div>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteArchive(item.id)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : activeTab === 'class' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={classSearchQuery}
                  onChange={(e) => setClassSearchQuery(e.target.value)}
                  placeholder="수업자료 제목, 과목명, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                >
                  {showClassForm ? '입력 닫기' : '+ 새 수업자료 등록'}
                </button>
              )}
            </div>

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allClassTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedClassTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedClassTag === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* 관리자 전용: 새 수업자료 등록 폼 */}
            {isAdmin && showClassForm && (
              <form
                onSubmit={handleAddClassMaterial}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  새 수업자료 등록
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="수업자료 제목 *"
                    value={newClassMaterial.title}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-sky-50/500">
                        <span className="font-medium text-slate-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                      {item.quote && (
                        <blockquote className="text-xs text-slate-700 bg-sky-50/70 border-l-3 border-blue-500 pl-3 py-2 rounded-r">
                          “{item.quote}”
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-900"
                      >
                        {item.linkLabel || '수업자료 열기'} ↗
                      </a>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClassMaterial(item.id)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  연구 아이디어 &amp; 초고 작업실
                </h2>
                <p className="text-sm text-sky-50/500">
                  {isAdmin
                    ? '강의안, 에세이, 논문 초고 아이디어를 자유롭게 기록하고 수정할 수 있습니다.'
                    : '공개된 연구 아이디어와 초고 목록입니다. (작성 및 수정은 관리자 로그인 후 가능합니다)'}
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenNewIdea}
                  className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer self-start sm:self-auto"
                >
                  + 새 아이디어 작성
                </button>
              )}
            </div>

            {/* 관리자 전용: AI 초고/아이디어 생성 패널 */}
            {isAdmin && (
              <div className="bg-white p-5 rounded-xl border border-sky-200 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-blue-800">
                      ✨ Gemini AI 초고 &amp; 아이디어 자동 생성
                    </h3>
                    <p className="text-xs text-slate-500">
                      연구주제나 기존 연구자료를 선택하면 gemini-3.5-flash-lite가 초고를 작성해 줍니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowApiKeyInput(!showApiKeyInput)}
                    className="px-3 py-1.5 bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    {geminiApiKey ? '🔑 API 키 변경/삭제' : '🔑 Gemini API 키 설정'}
                  </button>
                </div>

                {showApiKeyInput && (
                  <div className="flex gap-2">
                    <input
                      type="password"
                      placeholder="AIzaSy... 형태의 Gemini API 키를 입력하세요"
                      value={geminiApiKey}
                      onChange={(e) => handleSaveApiKey(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    {geminiApiKey && (
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium hover:bg-rose-100 cursor-pointer shrink-0"
                      >
                        키 초기화
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={aiSourceType}
                    onChange={(e) => {
                      setAiSourceType(e.target.value);
                      setAiSourceId('');
                    }}
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="topic">기준: 연구주제 선택</option>
                    <option value="archive">기준: 연구자료 선택</option>
                  </select>

                  <select
                    value={aiSourceId}
                    onChange={(e) => setAiSourceId(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">
                      (선택 안 함 — 영어학 일반 연구 아이디어 생성)
                    </option>
                    {aiSourceType === 'topic'
                      ? topics.map((t) => (
                          <option key={t.id} value={t.id}>
                            [주제] {t.title}
                          </option>
                        ))
                      : archives.map((a) => (
                          <option key={a.id} value={a.id}>
                            [자료] {a.title}
                          </option>
                        ))}
                  </select>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleGenerateIdeaWithAI}
                    disabled={aiIdeaLoading}
                    className="px-4 py-2 bg-sky-700 text-white text-sm font-medium rounded-lg hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                  >
                    {aiIdeaLoading ? 'AI 초고 생성 중...' : '✨ AI 초고 생성하기'}
                  </button>
                </div>

                {aiIdeaError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2.5 rounded-lg">
                    {aiIdeaError}
                  </div>
                )}

                {aiGeneratedIdea && (
                  <div className="bg-sky-50/60 border border-sky-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        {aiGeneratedIdea.title}
                      </h4>
                      <button
                        type="button"
                        onClick={handleSaveGeneratedIdeaToFirestore}
                        className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shrink-0"
                      >
                        💾 이 초고를 Firestore에 바로 저장
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {aiGeneratedIdea.content}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 아이디어 작성/수정 폼 (관리자 전용) */}
            {isAdmin && showIdeaForm && (
              <form
                onSubmit={handleSaveIdea}
                className="bg-white p-5 rounded-xl border border-slate-300 shadow-sm space-y-4"
              >
                <h3 className="text-base font-bold text-slate-900">
                  {editingIdeaId ? '아이디어 / 초고 수정' : '새 아이디어 작성'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="제목 *"
                    value={ideaForm.title}
                    onChange={(e) =>
                      setIdeaForm({ ...ideaForm, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <select
                    value={ideaForm.status}
                    onChange={(e) =>
                      setIdeaForm({ ...ideaForm, status: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="아이디어">아이디어</option>
                    <option value="초고 작성 중">초고 작성 중</option>
                    <option value="검토 완료">검토 완료</option>
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="태그 (쉼표로 구분: 강의안, 비평)"
                  value={ideaForm.tags}
                  onChange={(e) =>
                    setIdeaForm({ ...ideaForm, tags: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <textarea
                  rows={5}
                  placeholder="내용이나 초고를 자유롭게 작성하세요..."
                  value={ideaForm.content}
                  onChange={(e) =>
                    setIdeaForm({ ...ideaForm, content: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm leading-relaxed"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowIdeaForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    저장하기
                  </button>
                </div>
              </form>
            )}

            {/* 아이디어 목록 */}
            {ideas.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 아이디어가 없습니다.
              </div>
            ) : activeTab === 'class' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={classSearchQuery}
                  onChange={(e) => setClassSearchQuery(e.target.value)}
                  placeholder="수업자료 제목, 과목명, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                >
                  {showClassForm ? '입력 닫기' : '+ 새 수업자료 등록'}
                </button>
              )}
            </div>

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allClassTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedClassTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedClassTag === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* 관리자 전용: 새 수업자료 등록 폼 */}
            {isAdmin && showClassForm && (
              <form
                onSubmit={handleAddClassMaterial}
                className="bg-white p-5 rounded-xl border border-sky-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  새 수업자료 등록
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="수업자료 제목 *"
                    value={newClassMaterial.title}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, title: e.target.value })
                    }
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sky-50/500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-sky-50/500">
                        <span className="font-medium text-slate-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.summary}
                      </p>
                      {item.quote && (
                        <blockquote className="text-xs text-slate-700 bg-sky-50/70 border-l-3 border-blue-500 pl-3 py-2 rounded-r">
                          “{item.quote}”
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-900"
                      >
                        {item.linkLabel || '수업자료 열기'} ↗
                      </a>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClassMaterial(item.id)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
              <div className="space-y-4">
                {ideas.map((idea) => (
                  <article
                    key={idea.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            STATUS_STYLES[idea.status] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {idea.status}
                        </span>
                        <span className="text-xs text-slate-400">
                          수정일: {idea.updatedAt}
                        </span>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleEditIdea(idea)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteIdea(idea.id)}
                            className="text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            삭제
                          </button>
                        </div>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      {idea.title}
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {idea.content}
                    </p>

                    {(idea.tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {idea.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-sky-50/500">
        영어학 연구·수업자료 아카이브 · Firebase Auth &amp; Firestore 연동
      </footer>
    </div>
  );
}
