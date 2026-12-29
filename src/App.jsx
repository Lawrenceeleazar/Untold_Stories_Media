import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BookOpen, BriefcaseBusiness, CheckCircle2, ChevronRight,
  GraduationCap, HeartPulse, Menu, Newspaper, Search, Send, ShieldCheck,
  UserRound, X, ImagePlus, Clock3, LogOut, LayoutDashboard, ExternalLink
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const CATEGORIES = ["Lifestyle", "Education", "Business", "Health", "Entertainment", "Technology", "Opinion", "Other"];
const CONTACT = {
  address: "P. M. B. 05, Ozoro – Kwale Road, Delta State",
  phone: "+234 904 548 6364",
  schoolEmail: "hello@sdu.edu.ng",
  mediaEmail: "desirevictor792@gmail.com",
  portal: "https://student.sduportal.ng/login"
};

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function App() {
  const [page, setPage] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [articles, setArticles] = useState([]);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [articleForm, setArticleForm] = useState({ title: "", excerpt: "", body: "", category: "Lifestyle" });
  const [imageFile, setImageFile] = useState(null);
  const [submissions, setSubmissions] = useState([]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) { setProfile(null); return; }
    loadProfile();
  }, [user]);

  useEffect(() => { loadPublicArticles(); }, []);

  useEffect(() => {
    if (user && profile && ["reporter", "editor", "admin"].includes(profile.role)) loadSubmissions();
  }, [user, profile]);

  async function loadProfile() {
    const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
    if (!error) setProfile(data);
  }

  async function loadPublicArticles() {
    if (!isSupabaseConfigured) { setArticles([]); return; }
    const { data } = await supabase.from("articles")
      .select("id,title,slug,excerpt,body,category,image_url,created_at,author_id")
      .eq("status", "published").order("published_at", { ascending: false }).limit(30);
    setArticles(data || []);
  }

  async function loadSubmissions() {
    if (!isSupabaseConfigured || !user) return;
    let query = supabase.from("articles").select("*").order("updated_at", { ascending: false });
    if (profile?.role === "reporter") query = query.eq("author_id", user.id);
    const { data } = await query;
    setSubmissions(data || []);
  }

  function go(next) {
    setPage(next);
    setMenuOpen(false);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleAuth(e) {
    e.preventDefault();
    if (!isSupabaseConfigured) { setNotice("Connect your Supabase project first. See the setup guide in the downloaded project."); return; }
    setLoading(true); setNotice("");
    try {
      if (authMode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: authForm.email, password: authForm.password,
          options: { data: { full_name: authForm.name } }
        });
        if (error) throw error;
        setNotice(data.session ? "Account created. You can now sign in." : "Registration received. Check your email to confirm your account, then sign in.");
        setAuthMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: authForm.email, password: authForm.password });
        if (error) throw error;
        go("dashboard");
      }
    } catch (err) { setNotice(err.message || "Authentication failed."); }
    finally { setLoading(false); }
  }

  async function signOut() {
    if (isSupabaseConfigured) await supabase.auth.signOut();
    setUser(null); setProfile(null); setSubmissions([]); go("home");
  }

  async function saveArticle(e, submitForReview) {
    e.preventDefault();
    if (!user || !isSupabaseConfigured) { setNotice("Please sign in before submitting an article."); return; }
    if (!articleForm.title.trim() || !articleForm.body.trim()) { setNotice("Add an article title and full story."); return; }
    setLoading(true); setNotice("");
    try {
      let imageUrl = null;
      if (imageFile) {
        if (!imageFile.type.startsWith("image/") || imageFile.size > 5 * 1024 * 1024) {
          throw new Error("Please choose an image under 5 MB.");
        }
        const safeName = `${user.id}/${Date.now()}-${slugify(imageFile.name)}`;
        const { error: uploadError } = await supabase.storage.from("article-images").upload(safeName, imageFile, { upsert: false });
        if (uploadError) throw uploadError;
        const { data } = supabase.storage.from("article-images").getPublicUrl(safeName);
        imageUrl = data.publicUrl;
      }
      const payload = {
        title: articleForm.title.trim(),
        slug: `${slugify(articleForm.title)}-${Date.now().toString().slice(-6)}`,
        excerpt: articleForm.excerpt.trim(),
        body: articleForm.body.trim(),
        category: articleForm.category,
        image_url: imageUrl,
        author_id: user.id,
        status: submitForReview ? "submitted" : "draft"
      };
      const { error } = await supabase.from("articles").insert(payload);
      if (error) throw error;
      setArticleForm({ title: "", excerpt: "", body: "", category: "Lifestyle" });
      setImageFile(null);
      setNotice(submitForReview ? "Your story has been sent to the editors for review." : "Draft saved.");
      await loadSubmissions();
      go("dashboard");
    } catch (err) { setNotice(err.message || "Could not save your article."); }
    finally { setLoading(false); }
  }

  async function reviewArticle(id, status) {
    const note = status === "revision_requested" ? window.prompt("What should the reporter revise?") : "";
    if (status === "revision_requested" && note === null) return;
    const { error } = await supabase.rpc("review_article", {
      target_article_id: id, next_status: status, editor_note: note || null
    });
    if (error) setNotice(error.message);
    else { setNotice(`Article ${status.replaceAll("_", " ")}.`); await loadSubmissions(); await loadPublicArticles(); }
  }

  const visibleArticles = useMemo(() => articles.filter(a => {
    const matchesCategory = activeCategory === "All" || a.category === activeCategory;
    const haystack = `${a.title} ${a.excerpt} ${a.category}`.toLowerCase();
    return matchesCategory && haystack.includes(search.toLowerCase());
  }), [articles, activeCategory, search]);

  const isEditor = profile?.role === "editor" || profile?.role === "admin";

  return <div className="app">
    <div className="topbar"><span>Independent digital media · Delta State, Nigeria</span><span>Stories that inform. Ideas that inspire.</span></div>
    <header className="header">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); go("home"); }}>
        <span className="brand-mark">USM</span><span><b>UNTOLD STORIES MEDIA</b><small>STORIES BEYOND THE HEADLINES</small></span>
      </a>
      <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu">{menuOpen ? <X/> : <Menu/>}</button>
      <nav className={menuOpen ? "nav open" : "nav"}>
        <button onClick={() => go("home")}>Home</button>
        <a href="#topics" onClick={() => setMenuOpen(false)}>Topics</a>
        <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
        <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
        <a className="portal-link" href={CONTACT.portal} target="_blank" rel="noreferrer">Student portal <ExternalLink size={13}/></a>
        {user ? <button className="nav-cta" onClick={() => go("dashboard")}>My newsroom</button> : <button className="nav-cta" onClick={() => { setAuthMode("login"); go("auth"); }}>Reporter login</button>}
      </nav>
    </header>

    {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}

    {page === "home" && <>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow">A broader view of the world around you</div>
          <h1>Stories that inform.<br/><em>Ideas that inspire.</em></h1>
          <p>Discover useful information and fresh perspectives across lifestyle, education, business, health and many other topics.</p>
          <div className="hero-actions"><a className="button gold" href="#latest">Explore stories <ArrowRight size={16}/></a><button className="button ghost" onClick={() => { setAuthMode("register"); go("auth"); }}>Become a contributor</button></div>
        </div>
        <div className="hero-art"><div className="hero-art-label">UNTOLD STORIES / DIGITAL MEDIA</div><div className="hero-art-title">Beyond<br/>the obvious.</div><div className="hero-art-bottom"><span>Curiosity</span><span>Knowledge</span><span>Perspective</span></div></div>
      </section>

      <section className="ticker"><b>OUR COVERAGE</b><span>LIFESTYLE</span><i>✦</i><span>EDUCATION</span><i>✦</i><span>BUSINESS</span><i>✦</i><span>HEALTH</span><i>✦</i><span>TECHNOLOGY</span><i>✦</i><span>ENTERTAINMENT</span></section>

      <section className="section" id="latest">
        <div className="section-heading"><div><div className="eyebrow">THE LATEST</div><h2>Stories worth your time</h2><p>Read published articles from our contributors.</p></div></div>
        <div className="search-row"><div className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search stories, topics or keywords"/></div></div>
        <div className="chips">{["All", ...CATEGORIES].map(c => <button key={c} className={activeCategory === c ? "chip active" : "chip"} onClick={() => setActiveCategory(c)}>{c}</button>)}</div>
        {visibleArticles.length ? <div className="article-grid">{visibleArticles.map(a => <article className="article-card" key={a.id} onClick={() => { setSelectedArticle(a); go("article"); }}>
          {a.image_url ? <img src={a.image_url} alt="" className="article-image"/> : <div className="article-placeholder"><Newspaper size={34}/><span>{a.category}</span></div>}
          <div className="article-content"><div className="category">{a.category}</div><h3>{a.title}</h3><p>{a.excerpt || a.body?.slice(0,130)}</p><span className="read-more">Read story <ArrowRight size={14}/></span></div>
        </article>)}</div> : <div className="empty"><BookOpen size={30}/><h3>No published stories yet</h3><p>Our newsroom is getting ready. Check back soon for new stories.</p></div>}
      </section>

      <section className="topic-section" id="topics"><div className="section-heading"><div><div className="eyebrow">EXPLORE BY INTEREST</div><h2>Many topics. One destination.</h2></div></div>
        <div className="topic-grid">
          <button onClick={() => {setActiveCategory("Lifestyle"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><UserRound/><b>Lifestyle</b><span>Everyday living, culture and personal growth</span></button>
          <button onClick={() => {setActiveCategory("Education"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><GraduationCap/><b>Education</b><span>Learning, skills and academic opportunities</span></button>
          <button onClick={() => {setActiveCategory("Business"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><BriefcaseBusiness/><b>Business</b><span>Entrepreneurship, money and the marketplace</span></button>
          <button onClick={() => {setActiveCategory("Health"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><HeartPulse/><b>Health</b><span>Wellbeing information from reliable sources</span></button>
        </div>
      </section>

      <section className="about-band" id="about"><div className="about-inner"><div className="eyebrow">ABOUT UNTOLD STORIES MEDIA</div><h2>Information for curious minds.</h2><p>Untold Stories Media is a digital media platform sharing informative, engaging and responsible content across lifestyle, education, business, health and other areas of interest. Our goal is to make useful information easier to discover and understand.</p><button className="button gold" onClick={() => {setAuthMode("register");go("auth");}}>Write with us <ArrowRight size={16}/></button></div></section>
      <section className="contributor-cta"><div><div className="eyebrow">JOIN THE NEWSROOM</div><h2>Have a story worth sharing?</h2><p>Register as a contributor and send your article to our editorial team. Stories are reviewed before publication.</p></div><button className="button navy" onClick={() => {setAuthMode("register");go("auth");}}>Register as a reporter <ArrowRight size={16}/></button></section>
    </>}

    {page === "auth" && <main className="portal-page"><div className="auth-card"><div className="eyebrow">CONTRIBUTOR PORTAL</div><h1>{authMode === "register" ? "Create your reporter account" : "Welcome back"}</h1><p>{authMode === "register" ? "Join the contributor community. Your account starts with reporter access." : "Sign in to manage your stories and submissions."}</p>
      <form onSubmit={handleAuth} className="form">
        {authMode === "register" && <label>Full name<input required value={authForm.name} onChange={e => setAuthForm({...authForm,name:e.target.value})} placeholder="Your full name"/></label>}
        <label>Email address<input required type="email" value={authForm.email} onChange={e => setAuthForm({...authForm,email:e.target.value})} placeholder="you@example.com"/></label>
        <label>Password<input required minLength="8" type="password" value={authForm.password} onChange={e => setAuthForm({...authForm,password:e.target.value})} placeholder="At least 8 characters"/></label>
        <button className="button navy full" disabled={loading}>{loading ? "Please wait…" : authMode === "register" ? "Create account" : "Sign in"} <ArrowRight size={16}/></button>
      </form>
      <p className="switch-auth">{authMode === "register" ? "Already registered?" : "New to the newsroom?"} <button onClick={() => setAuthMode(authMode === "register" ? "login" : "register")}>{authMode === "register" ? "Sign in" : "Create reporter account"}</button></p>
      <p className="small-note">Reporter accounts cannot publish directly. Every submitted article must be reviewed by an editor.</p>
    </div></main>}

    {page === "dashboard" && <main className="dashboard-page"><div className="dashboard-top"><div><div className="eyebrow">CONTRIBUTOR WORKSPACE</div><h1>{isEditor ? "Editorial dashboard" : "My reporter dashboard"}</h1><p>{user?.email} · {profile?.role || "Loading role…"}</p></div><button className="button light" onClick={signOut}><LogOut size={16}/> Sign out</button></div>
      {!isSupabaseConfigured ? <div className="empty">Connect Supabase to activate accounts and the editorial dashboard.</div> : <>
      <div className="dashboard-actions">{!isEditor && <button className="button gold" onClick={() => go("submit")}><Send size={16}/> Submit a story</button>}<button className="button light" onClick={loadSubmissions}>Refresh submissions</button></div>
      <div className="stats-row"><div><span>{submissions.length}</span><small>{isEditor ? "Total submissions" : "My submissions"}</small></div><div><span>{submissions.filter(a=>a.status==="submitted").length}</span><small>Awaiting review</small></div><div><span>{submissions.filter(a=>a.status==="published").length}</span><small>Published</small></div></div>
      <div className="submission-list"><h2>{isEditor ? "Editorial queue" : "Your articles"}</h2>{submissions.length === 0 ? <div className="empty"><Clock3/><p>No submissions yet.</p></div> : submissions.map(a=><div className="submission" key={a.id}><div><div className="category">{a.category}</div><h3>{a.title}</h3><p>{a.excerpt}</p><span className={`status ${a.status}`}>{a.status.replaceAll("_"," ")}</span>{a.editor_note && <p className="editor-note">Editor's note: {a.editor_note}</p>}</div>
        {isEditor && a.status === "submitted" && <div className="review-actions"><button onClick={()=>reviewArticle(a.id,"published")} className="approve">Publish</button><button onClick={()=>reviewArticle(a.id,"revision_requested")} className="revise">Request revision</button><button onClick={()=>reviewArticle(a.id,"rejected")} className="reject">Reject</button></div>}
      </div>)}</div>
      </>}
    </main>}

    {page === "submit" && <main className="portal-page"><div className="auth-card wide"><div className="eyebrow">NEW CONTRIBUTION</div><h1>Submit an article</h1><p>Give the editors enough information to review your story. Your submission will not appear publicly until approved.</p>
      <form className="form" onSubmit={e=>saveArticle(e,true)}>
        <label>Article headline<input required maxLength="150" value={articleForm.title} onChange={e=>setArticleForm({...articleForm,title:e.target.value})} placeholder="Write a clear, engaging headline"/></label>
        <label>Category<select value={articleForm.category} onChange={e=>setArticleForm({...articleForm,category:e.target.value})}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Short summary<textarea rows="2" maxLength="280" value={articleForm.excerpt} onChange={e=>setArticleForm({...articleForm,excerpt:e.target.value})} placeholder="Summarise the article in a few sentences"/></label>
        <label>Full article<textarea required rows="10" value={articleForm.body} onChange={e=>setArticleForm({...articleForm,body:e.target.value})} placeholder="Write your article here. Include sources for factual claims."/></label>
        <label className="upload-label"><ImagePlus size={18}/> Featured image (optional)<input type="file" accept="image/*" onChange={e=>setImageFile(e.target.files?.[0] || null)}/><small>Image file, maximum 5 MB.</small></label>
        <div className="form-actions"><button type="button" className="button light" onClick={e=>saveArticle(e,false)}>Save draft</button><button className="button navy" disabled={loading}>{loading?"Sending…":"Submit for editorial review"} <Send size={15}/></button></div>
      </form>
    </div></main>}

    {page === "article" && selectedArticle && <main className="article-page"><button className="back-link" onClick={()=>go("home")}>← Back to stories</button><div className="category">{selectedArticle.category}</div><h1>{selectedArticle.title}</h1><p className="article-deck">{selectedArticle.excerpt}</p>{selectedArticle.image_url && <img className="article-hero-image" src={selectedArticle.image_url} alt=""/>}<div className="article-body">{selectedArticle.body?.split("\n").filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}</div></main>}

    <footer id="contact"><div className="footer-grid"><div><div className="brand footer-brand"><span className="brand-mark">USM</span><span><b>UNTOLD STORIES MEDIA</b><small>STORIES BEYOND THE HEADLINES</small></span></div><p>Informative stories and perspectives across the topics that matter.</p></div><div><h4>Explore</h4><a href="#topics">Topics</a><button onClick={()=>go("auth")}>Reporter portal</button><a href={CONTACT.portal} target="_blank" rel="noreferrer">Student login portal</a></div><div><h4>Contact</h4><p>{CONTACT.address}</p><a href={`tel:${CONTACT.phone.replaceAll(" ","")}`}>{CONTACT.phone}</a><a href={`mailto:${CONTACT.schoolEmail}`}>{CONTACT.schoolEmail}</a><a href={`mailto:${CONTACT.mediaEmail}`}>{CONTACT.mediaEmail}</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} Untold Stories Media</span><span>Independent digital media platform</span></div></footer>
  </div>;
}

export default App;
