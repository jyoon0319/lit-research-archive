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
  '아이디어': 'bg-amber-50 text-amber-800 border-amber-200',
  '초고 작성 중': 'bg-sky-50 text-sky-800 border-sky-200',
  '검토 완료': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export default function App() {
  const [activeTab, setActiveTab] = useState('archive'); // 'archive' | 'class' | 'ideas'
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const isAdmin = Boolean(user && user.email === ADMIN_EMAIL);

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
  });

  // 아이디어/초고 상태 (Firestore)
  const [ideas, setIdeas] = useState([]);
  const [editingIdeaId, setEditingIdeaId] = useState(null);
  const [ideaForm, setIdeaForm] = useState({
    title: '',
    status: '아이디어',
    tags: '',
    content: '',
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
      setShowArchiveForm(false);
      setShowClassForm(false);
      setShowIdeaForm(false);
    } catch (err) {
      console.error('로그아웃 오류:', err);
    }
  };

  const allTags = useMemo(() => {
    const tagSet = new Set();
    archives.forEach((item) => (item.tags || []).forEach((t) => tagSet.add(t)));
    return ['전체', ...Array.from(tagSet)];
  }, [archives]);

  const filteredArchives = useMemo(() => {
    return archives.filter((item) => {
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
      });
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
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      {/* 상단 헤더 */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-amber-800">
              English Linguistics Research Lab
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
              영어학 연구·수업자료 아카이브 &amp; 아이디어 노트
            </h1>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            {authLoading ? (
              <span className="text-xs text-stone-400">로그인 확인 중...</span>
            ) : user ? (
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    isAdmin
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-100 text-stone-700 border-stone-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isAdmin ? 'bg-emerald-400' : 'bg-stone-400'
                    }`}
                  />
                  {isAdmin ? '관리자' : '열람자'} ({user.email})
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-100 text-stone-700 hover:bg-stone-200 cursor-pointer"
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
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 transition-colors cursor-pointer shrink-0"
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
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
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
                className="bg-white p-5 rounded-xl border border-amber-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-medium text-stone-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-stone-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:text-amber-950"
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
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Google 로그인 (관리자용)
              </button>
            )}
          </div>
        </div>

        {/* 내비게이션 탭 */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex gap-6 border-t border-stone-100">
          <button
            type="button"
            onClick={() => setActiveTab('archive')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'archive'
                ? 'border-amber-800 text-amber-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            연구 자료 아카이브 ({archives.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('class')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'class'
                ? 'border-amber-800 text-amber-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            수업자료 아카이브 ({classMaterials.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ideas')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'ideas'
                ? 'border-amber-800 text-amber-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            콘텐츠 아이디어 &amp; 초고 ({ideas.length})
          </button>
        </div>
      </header>

      {/* 메인 콘텐츠 */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'archive' ? (
          <section className="space-y-6">
            {/* 검색 및 관리자 추가 버튼 */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="논문 제목, 저자, 키워드로 검색..."
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowArchiveForm(!showArchiveForm)}
                  className="px-4 py-2.5 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 transition-colors cursor-pointer shrink-0"
                >
                  {showArchiveForm ? '입력 닫기' : '+ 새 연구 자료 등록'}
                </button>
              )}
            </div>

            {/* 태그 필터 */}
            <div className="flex flex-wrap gap-2">
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedTag === tag
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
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
                className="bg-white p-5 rounded-xl border border-amber-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="저자 / 발표자 (예: 홍길동 교수)"
                    value={newArchive.author}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, author: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="발표 연도 (예: 2026)"
                    value={newArchive.year}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, year: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 모더니즘, 시학)"
                    value={newArchive.tags}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="외부 논문/파일 링크 (https://...)"
                    value={newArchive.link}
                    onChange={(e) =>
                      setNewArchive({ ...newArchive, link: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="연구 요약 및 세미나 참고 사항"
                  value={newArchive.summary}
                  onChange={(e) =>
                    setNewArchive({ ...newArchive, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowArchiveForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 cursor-pointer"
                  >
                    아카이브에 저장
                  </button>
                </div>
              </form>
            )}

            {/* 연구 자료 카드 목록 */}
            {filteredArchives.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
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
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 transition-colors cursor-pointer shrink-0"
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
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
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
                className="bg-white p-5 rounded-xl border border-amber-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-medium text-stone-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-stone-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:text-amber-950"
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
                    className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-medium text-stone-700">
                          {item.author}
                        </span>
                        <span>{item.year}</span>
                      </div>
                      <h3 className="text-lg font-bold text-stone-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:text-amber-950"
                      >
                        {item.linkLabel || '원문 링크'} ↗
                      </a>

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
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 transition-colors cursor-pointer shrink-0"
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
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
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
                className="bg-white p-5 rounded-xl border border-amber-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-medium text-stone-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-stone-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:text-amber-950"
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
                <h2 className="text-lg font-bold text-stone-900">
                  연구 아이디어 &amp; 초고 작업실
                </h2>
                <p className="text-sm text-stone-500">
                  {isAdmin
                    ? '강의안, 에세이, 논문 초고 아이디어를 자유롭게 기록하고 수정할 수 있습니다.'
                    : '공개된 연구 아이디어와 초고 목록입니다. (작성 및 수정은 관리자 로그인 후 가능합니다)'}
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenNewIdea}
                  className="px-4 py-2.5 bg-stone-900 text-white text-sm font-medium rounded-lg hover:bg-stone-800 transition-colors cursor-pointer self-start sm:self-auto"
                >
                  + 새 아이디어 작성
                </button>
              )}
            </div>

            {/* 아이디어 작성/수정 폼 (관리자 전용) */}
            {isAdmin && showIdeaForm && (
              <form
                onSubmit={handleSaveIdea}
                className="bg-white p-5 rounded-xl border border-stone-300 shadow-sm space-y-4"
              >
                <h3 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <select
                    value={ideaForm.status}
                    onChange={(e) =>
                      setIdeaForm({ ...ideaForm, status: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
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
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <textarea
                  rows={5}
                  placeholder="내용이나 초고를 자유롭게 작성하세요..."
                  value={ideaForm.content}
                  onChange={(e) =>
                    setIdeaForm({ ...ideaForm, content: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm leading-relaxed"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowIdeaForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-stone-900 text-white text-sm font-medium rounded-lg hover:bg-stone-800 cursor-pointer"
                  >
                    저장하기
                  </button>
                </div>
              </form>
            )}

            {/* 아이디어 목록 */}
            {ideas.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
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
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-700"
                  >
                    지우기
                  </button>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowClassForm(!showClassForm)}
                  className="px-4 py-2.5 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 transition-colors cursor-pointer shrink-0"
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
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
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
                className="bg-white p-5 rounded-xl border border-amber-200 shadow-sm space-y-4"
              >
                <h2 className="text-base font-bold text-stone-900">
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
                    className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="과목명 (예: 영어통사론)"
                    value={newClassMaterial.course}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, course: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="주차 / 학기 (예: 2026-1학기 3주차)"
                    value={newClassMaterial.week}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, week: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="태그 (쉼표로 구분: 통사론, to부정사)"
                    value={newClassMaterial.tags}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, tags: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    placeholder="강의안/유인물 링크 (https://...)"
                    value={newClassMaterial.link}
                    onChange={(e) =>
                      setNewClassMaterial({ ...newClassMaterial, link: e.target.value })
                    }
                    className="px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="수업자료 설명 및 과제 안내"
                  value={newClassMaterial.summary}
                  onChange={(e) =>
                    setNewClassMaterial({ ...newClassMaterial, summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClassForm(false)}
                    className="px-4 py-2 text-sm text-stone-600 hover:text-stone-900"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-800 text-white text-sm font-medium rounded-lg hover:bg-amber-900 cursor-pointer"
                  >
                    수업자료 저장
                  </button>
                </div>
              </form>
            )}

            {/* 수업자료 카드 목록 */}
            {filteredClassMaterials.length === 0 ? (
              <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-stone-500 text-sm">
                등록된 수업자료가 없거나 검색 조건에 맞는 자료가 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClassMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-medium text-stone-700">
                          {item.course}
                        </span>
                        <span>{item.week}</span>
                      </div>
                      <h3 className="text-lg font-bold text-stone-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:text-amber-950"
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
                    className="bg-white rounded-xl border border-stone-200 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            STATUS_STYLES[idea.status] ||
                            'bg-stone-100 text-stone-700 border-stone-200'
                          }`}
                        >
                          {idea.status}
                        </span>
                        <span className="text-xs text-stone-400">
                          수정일: {idea.updatedAt}
                        </span>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleEditIdea(idea)}
                            className="text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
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

                    <h3 className="text-base sm:text-lg font-bold text-stone-900">
                      {idea.title}
                    </h3>
                    <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                      {idea.content}
                    </p>

                    {(idea.tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {idea.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-stone-100 text-stone-600 rounded text-xs"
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

      <footer className="border-t border-stone-200 bg-white py-5 text-center text-xs text-stone-500">
        영어학 연구·수업자료 아카이브 · Firebase Auth &amp; Firestore 연동
      </footer>
    </div>
  );
}
