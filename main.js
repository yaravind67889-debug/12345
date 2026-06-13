import { createClient } from '@supabase/supabase-js';
import './style.css';

// Supabase Configuration
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// App State
const state = {
  user: null,
  profile: null,
  currentPage: 'landing',
  currentTest: null,
  testAnswers: {},
  testTimer: null,
  testTimeRemaining: 0,
  markedQuestions: new Set(),
  currentQuestionIndex: 0,
  isAdmin: false,
  theme: localStorage.getItem('theme') || 'light'
};

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

async function initApp() {
  // Apply saved theme
  document.documentElement.setAttribute('data-theme', state.theme);
  updateThemeIcon();

  // Check auth state
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) {
    await handleAuthStateChange(session.user);
  }

  // Listen for auth changes
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session?.user) {
      await handleAuthStateChange(session.user);
    } else if (event === 'SIGNED_OUT') {
      handleSignOut();
    }
  });

  // Setup event listeners
  setupEventListeners();

  // Hide loading screen
  setTimeout(() => {
    document.getElementById('loading-screen').classList.add('hidden');
  }, 500);

  // Load initial data
  loadMockTests();
  loadPreviousPapers();
  loadStudyMaterials();
  loadNotifications();
  loadLeaderboard();
}

async function handleAuthStateChange(user) {
  state.user = user;

  // Fetch profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (profile) {
    state.profile = profile;
    state.isAdmin = profile.is_admin || false;
  } else {
    // Create profile if doesn't exist
    const newProfile = {
      id: user.id,
      email: user.email,
      name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
      avatar_url: user.user_metadata?.avatar_url || '',
      study_streak: 0,
      total_tests_taken: 0
    };
    const { data } = await supabase.from('profiles').insert([newProfile]).select();
    state.profile = data?.[0] || newProfile;
  }

  updateUIForAuth();
}

function handleSignOut() {
  state.user = null;
  state.profile = null;
  state.isAdmin = false;

  // Update UI
  document.getElementById('auth-buttons').classList.remove('hidden');
  document.getElementById('user-menu').classList.add('hidden');
  document.getElementById('mobile-auth-section').classList.remove('hidden');
  document.getElementById('mobile-user-section').classList.add('hidden');

  navigateTo('landing');
}

function updateUIForAuth() {
  if (state.user && state.profile) {
    document.getElementById('auth-buttons').classList.add('hidden');
    document.getElementById('user-menu').classList.remove('hidden');
    document.getElementById('mobile-auth-section').classList.add('hidden');
    document.getElementById('mobile-user-section').classList.remove('hidden');

    // Update avatar and name
    const avatar = state.profile.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(state.profile.name)}&background=4F46E5&color=fff`;
    document.getElementById('nav-avatar').src = avatar;
    document.getElementById('nav-username').textContent = state.profile.name;
    document.getElementById('profile-avatar').src = avatar;
    document.getElementById('profile-name').textContent = state.profile.name;
    document.getElementById('profile-email').textContent = state.profile.email;
    document.getElementById('edit-name').value = state.profile.name;

    // Update dashboard
    updateDashboard();

    // Add admin menu if admin
    if (state.isAdmin) {
      addAdminMenuItem();
    }
  }
}

function addAdminMenuItem() {
  const userDropdown = document.querySelector('#user-dropdown .dropdown-divider');
  if (userDropdown && !document.querySelector('[data-page="admin"]')) {
    const adminLink = document.createElement('a');
    adminLink.href = '#';
    adminLink.setAttribute('data-page', 'admin');
    adminLink.innerHTML = '<i class="fas fa-shield-alt"></i> Admin Panel';
    userDropdown.insertAdjacentElement('beforebegin', adminLink);
    adminLink.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo('admin');
    });
  }
}

// Event Listeners
function setupEventListeners() {
  // Navigation
  document.querySelectorAll('[data-page]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.getAttribute('data-page');
      navigateTo(page);
    });
  });

  // Theme toggle
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);

  // Mobile navigation
  document.getElementById('mobile-nav-toggle').addEventListener('click', openMobileDrawer);
  document.getElementById('mobile-drawer-close').addEventListener('click', closeMobileDrawer);
  document.getElementById('mobile-drawer-overlay').addEventListener('click', closeMobileDrawer);

  // Auth forms
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('signup-form').addEventListener('submit', handleSignUp);

  // Social auth
  document.getElementById('google-login')?.addEventListener('click', () => signInWithOAuth('google'));
  document.getElementById('google-signup')?.addEventListener('click', () => signInWithOAuth('google'));
  document.getElementById('github-login')?.addEventListener('click', () => signInWithOAuth('github'));
  document.getElementById('github-signup')?.addEventListener('click', () => signInWithOAuth('github'));

  // Logout
  document.getElementById('logout-btn').addEventListener('click', handleLogout);
  document.getElementById('mobile-logout-btn').addEventListener('click', handleLogout);

  // Password toggles
  document.querySelectorAll('.password-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = btn.previousElementSibling;
      const type = input.type === 'password' ? 'text' : 'password';
      input.type = type;
      btn.innerHTML = type === 'password' ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
    });
  });

  // Password strength
  document.getElementById('signup-password')?.addEventListener('input', (e) => {
    updatePasswordStrength(e.target.value);
  });

  // Scroll effect
  window.addEventListener('scroll', () => {
    const navbar = document.getElementById('navbar');
    if (window.scrollY > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  });

  // AI Tutor
  setupAITutor();

  // Test filters
  document.getElementById('subject-filter')?.addEventListener('change', filterTests);

  // Previous papers filter
  document.getElementById('year-filter')?.addEventListener('change', filterPapers);
  document.getElementById('papers-search')?.addEventListener('input', filterPapers);

  // Study materials
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => filterMaterials(tab.dataset.category));
  });
  document.querySelectorAll('.subject-tab').forEach(tab => {
    tab.addEventListener('click', () => filterMaterialsBySubject(tab.dataset.subject));
  });
  document.getElementById('materials-search')?.addEventListener('input', filterMaterials);

  // Notifications tabs
  document.querySelectorAll('.notif-tab').forEach(tab => {
    tab.addEventListener('click', () => filterNotifications(tab.dataset.type));
  });

  // Leaderboard tabs
  document.querySelectorAll('.lb-tab').forEach(tab => {
    tab.addEventListener('click', () => loadLeaderboard(tab.dataset.period));
  });

  // Profile tabs
  document.querySelectorAll('.profile-tab').forEach(tab => {
    tab.addEventListener('click', () => switchProfileTab(tab.dataset.tab));
  });

  document.getElementById('profile-form')?.addEventListener('submit', updateProfile);

  // Admin tabs
  document.querySelectorAll('.admin-tab').forEach(tab => {
    tab.addEventListener('click', () => switchAdminTab(tab.dataset.section));
  });

  // Modal close
  document.querySelectorAll('.modal-close, .modal-overlay').forEach(el => {
    el.addEventListener('click', closeModal);
  });

  // Test controls
  document.getElementById('test-submit')?.addEventListener('click', submitTest);
  document.getElementById('test-pause')?.addEventListener('click', pauseTest);
  document.getElementById('prev-question')?.addEventListener('click', prevQuestion);
  document.getElementById('next-question')?.addEventListener('click', nextQuestion);
  document.getElementById('mark-review')?.addEventListener('click', toggleMarkReview);
}

// Navigation
function navigateTo(page) {
  // Auth check for protected pages
  const protectedPages = ['dashboard', 'profile', 'ai-tutor', 'admin'];
  if (protectedPages.includes(page) && !state.user) {
    navigateTo('login');
    showToast('Please sign in to continue', 'warning');
    return;
  }

  // Admin check
  if (page === 'admin' && !state.isAdmin) {
    showToast('Access denied', 'error');
    return;
  }

  // Hide all pages
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));

  // Show target page
  const targetPage = document.getElementById(`page-${page}`);
  if (targetPage) {
    targetPage.classList.add('active');
    state.currentPage = page;

    // Page-specific loading
    switch(page) {
      case 'dashboard':
        updateDashboard();
        break;
      case 'ai-tutor':
        loadChatHistory();
        break;
      case 'profile':
        loadTestHistory();
        loadUserNotes();
        loadBookmarks();
        break;
      case 'admin':
        loadAdminData();
        break;
    }

    // Scroll to top
    window.scrollTo(0, 0);
  }

  // Update nav active state
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.page === page);
  });

  // Close mobile drawer
  closeMobileDrawer();
}

// Theme
function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('theme', state.theme);
  updateThemeIcon();
}

function updateThemeIcon() {
  const icon = document.querySelector('#theme-toggle i');
  icon.className = state.theme === 'light' ? 'fas fa-moon' : 'fas fa-sun';
}

// Mobile Drawer
function openMobileDrawer() {
  document.getElementById('mobile-drawer').classList.add('open');
  document.getElementById('mobile-drawer-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeMobileDrawer() {
  document.getElementById('mobile-drawer').classList.remove('open');
  document.getElementById('mobile-drawer-overlay').classList.remove('open');
  document.body.style.overflow = '';
}

// Authentication
async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    showToast(error.message, 'error');
    return;
  }

  showToast('Welcome back!', 'success');
  navigateTo('dashboard');
}

async function handleSignUp(e) {
  e.preventDefault();
  const name = document.getElementById('signup-name').value;
  const email = document.getElementById('signup-email').value;
  const password = document.getElementById('signup-password').value;

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name }
    }
  });

  if (error) {
    showToast(error.message, 'error');
    return;
  }

  showToast('Account created! Please check your email to confirm.', 'success');
  navigateTo('login');
}

async function signInWithOAuth(provider) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: window.location.origin
    }
  });

  if (error) {
    showToast(error.message, 'error');
  }
}

async function handleLogout(e) {
  e.preventDefault();
  await supabase.auth.signOut();
  showToast('Goodbye!', 'success');
}

// Password Strength
function updatePasswordStrength(password) {
  const strengthFill = document.querySelector('.strength-fill');
  const strengthText = document.querySelector('.strength-text');

  let strength = 0;
  if (password.length >= 6) strength++;
  if (password.length >= 10) strength++;
  if (/[A-Z]/.test(password)) strength++;
  if (/[0-9]/.test(password)) strength++;
  if (/[^A-Za-z0-9]/.test(password)) strength++;

  strengthFill.className = 'strength-fill';
  if (strength <= 2) {
    strengthFill.classList.add('weak');
    strengthText.textContent = 'Weak password';
  } else if (strength <= 3) {
    strengthFill.classList.add('medium');
    strengthText.textContent = 'Medium password';
  } else {
    strengthFill.classList.add('strong');
    strengthText.textContent = 'Strong password';
  }
}

// Dashboard
async function updateDashboard() {
  if (!state.user || !state.profile) return;

  document.getElementById('dashboard-username').textContent = state.profile.name;
  document.getElementById('dashboard-date').textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  document.getElementById('streak-count').textContent = state.profile.study_streak || 0;

  // Get test stats
  const { data: results } = await supabase
    .from('test_results')
    .select('*')
    .eq('user_id', state.user.id);

  if (results) {
    const totalTests = results.length;
    const avgScore = totalTests > 0
      ? Math.round(results.reduce((sum, r) => sum + (r.percentage || 0), 0) / totalTests)
      : 0;
    const totalQuestions = results.reduce((sum, r) => sum + (r.correct_answers || 0), 0);

    document.getElementById('tests-taken').textContent = totalTests;
    document.getElementById('avg-score').textContent = `${avgScore}%`;
    document.getElementById('questions-answered').textContent = totalQuestions;
    document.getElementById('profile-tests').textContent = totalTests;
    document.getElementById('profile-score').textContent = `${avgScore}%`;
    document.getElementById('profile-streak').textContent = state.profile.study_streak || 0;

    // Update performance chart
    const subjectScores = { Mathematics: 0, Physics: 0, Chemistry: 0 };
    const subjectCounts = { Mathematics: 0, Physics: 0, Chemistry: 0 };

    results.forEach(r => {
      if (r.subject_scores) {
        Object.entries(r.subject_scores).forEach(([subject, score]) => {
          if (subjectScores[subject] !== undefined) {
            subjectScores[subject] += score;
            subjectCounts[subject]++;
          }
        });
      }
    });

    ['Mathematics', 'Physics', 'Chemistry'].forEach(subject => {
      const avg = subjectCounts[subject] > 0
        ? Math.round(subjectScores[subject] / subjectCounts[subject])
        : 0;
      const bar = document.querySelector(`.chart-bar[data-subject="${subject}"]`);
      if (bar) {
        bar.style.setProperty('--height', `${avg}%`);
        bar.querySelector('.bar-value').textContent = `${avg}%`;
      }
    });
  }

  // Recent activity
  if (results && results.length > 0) {
    const activityList = document.getElementById('recent-activity-list');
    activityList.innerHTML = results.slice(0, 5).map(r => `
      <div class="activity-item">
        <div class="activity-icon"><i class="fas fa-clipboard-check"></i></div>
        <div class="activity-content">
          <span>Completed ${r.mock_test_id ? 'Mock Test' : 'Practice Test'}</span>
          <span class="activity-score">${r.percentage}% score</span>
        </div>
        <span class="activity-time">${new Date(r.completed_at).toLocaleDateString()}</span>
      </div>
    `).join('');
  }
}

// AI Tutor
function setupAITutor() {
  const input = document.getElementById('ai-input');
  const sendBtn = document.getElementById('ai-send');
  const languageToggle = document.querySelectorAll('.lang-btn');

  // Auto-resize textarea
  input?.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });

  // Send message
  sendBtn?.addEventListener('click', sendAIMessage);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendAIMessage();
    }
  });

  // Language toggle
  languageToggle.forEach(btn => {
    btn.addEventListener('click', () => {
      languageToggle.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Quick questions
  document.querySelectorAll('.quick-question').forEach(btn => {
    btn.addEventListener('click', () => {
      input.value = btn.dataset.question;
      input.focus();
    });
  });

  // History toggle
  document.getElementById('history-toggle')?.addEventListener('click', () => {
    document.getElementById('history-panel').classList.toggle('hidden');
  });
}

async function sendAIMessage() {
  const input = document.getElementById('ai-input');
  const message = input.value.trim();
  if (!message) return;

  const messagesContainer = document.getElementById('ai-messages');
  const language = document.querySelector('.lang-btn.active')?.dataset.lang || 'english';
  const subject = document.getElementById('ai-subject')?.value || 'general';

  // Add user message
  const userMessage = document.createElement('div');
  userMessage.className = 'ai-message user-message';
  userMessage.innerHTML = `<div class="message-bubble">${escapeHtml(message)}</div>`;
  messagesContainer.appendChild(userMessage);

  input.value = '';
  input.style.height = 'auto';

  // Add typing indicator
  const typingDiv = document.createElement('div');
  typingDiv.className = 'ai-message';
  typingDiv.innerHTML = `
    <div class="ai-avatar"><i class="fas fa-robot"></i></div>
    <div class="message-bubble">
      <div class="typing-indicator">
        <span></span><span></span><span></span>
      </div>
    </div>
  `;
  messagesContainer.appendChild(typingDiv);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;

  // Get AI response (simulated for now - would need Groq API key)
  const response = await getAIResponse(message, subject, language);

  // Remove typing indicator and add response
  typingDiv.remove();
  const aiMessage = document.createElement('div');
  aiMessage.className = 'ai-message';
  aiMessage.innerHTML = `
    <div class="ai-avatar"><i class="fas fa-robot"></i></div>
    <div class="message-bubble">${formatAIResponse(response)}</div>
  `;
  messagesContainer.appendChild(aiMessage);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;

  // Save to history
  if (state.user) {
    await supabase.from('chat_history').insert([{
      user_id: state.user.id,
      message,
      response,
      mode: language
    }]);
  }
}

async function getAIResponse(message, subject, language) {
  // This would call Groq API in production
  // For demo, return contextual responses based on keywords

  const lowerMsg = message.toLowerCase();

  if (lowerMsg.includes('newton') || lowerMsg.includes('law of motion')) {
    return `<strong>Newton's Laws of Motion:</strong><br><br>
    <strong>First Law (Law of Inertia):</strong> An object at rest stays at rest, and an object in motion stays in motion unless acted upon by an external force.<br><br>
    <strong>Second Law:</strong> F = ma (Force equals mass times acceleration)<br><br>
    <strong>Third Law:</strong> For every action, there is an equal and opposite reaction.`;
  }

  if (lowerMsg.includes('quadratic') || lowerMsg.includes('equation')) {
    return `<strong>Solving Quadratic Equations:</strong><br><br>
    A quadratic equation is: ax² + bx + c = 0<br><br>
    <strong>Methods to solve:</strong><br>
    1. Factoring<br>
    2. Quadratic Formula: x = (-b ± √(b²-4ac)) / 2a<br>
    3. Completing the square<br><br>
    <strong>Example:</strong> x² + 5x + 6 = 0<br>
    Factoring: (x+2)(x+3) = 0<br>
    Solutions: x = -2 or x = -3`;
  }

  if (lowerMsg.includes('periodic') || lowerMsg.includes('element')) {
    return `<strong>Periodic Table Overview:</strong><br><br>
    The periodic table organizes elements by atomic number and electron configuration.<br><br>
    <strong>Key Groups:</strong><br>
    - Group 1: Alkali metals (Li, Na, K...) - very reactive<br>
    - Group 2: Alkaline earth metals (Mg, Ca...)<br>
    - Group 17: Halogens (F, Cl, Br...) - highly reactive<br>
    - Group 18: Noble gases (He, Ne, Ar...) - inert<br><br>
    <strong>Periods:</strong> Rows indicate number of electron shells.`;
  }

  // Default response
  return `I understand you're asking about "${message}". This is a great question for POLYCET preparation!<br><br>
  ${subject !== 'general' ? `For <strong>${subject}</strong>, let me explain...<br><br>` : ''}
  This concept is important for your exam. Would you like me to:<br>
  1. Explain the concept in detail<br>
  2. Provide practice problems<br>
  3. Show how this appeared in previous papers<br><br>
  Just let me know how I can help!${language === 'telugu' ? '<br><br>తెలుగులో వివరించమంటే చెప్పండి!' : ''}`;
}

function formatAIResponse(text) {
  return text.replace(/\n/g, '<br>');
}

async function loadChatHistory() {
  if (!state.user) return;

  const { data: history } = await supabase
    .from('chat_history')
    .select('*')
    .eq('user_id', state.user.id)
    .order('created_at', { ascending: false })
    .limit(20);

  const historyList = document.getElementById('chat-history-list');
  if (history && history.length > 0) {
    historyList.innerHTML = history.map(h => `
      <div class="history-item">
        <div class="history-question">${escapeHtml(h.message)}</div>
        <div class="history-time">${new Date(h.created_at).toLocaleDateString()}</div>
      </div>
    `).join('');
  }
}

// Mock Tests
async function loadMockTests() {
  const { data: tests } = await supabase
    .from('mock_tests')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  const testsGrid = document.getElementById('tests-grid');
  if (tests && tests.length > 0) {
    testsGrid.innerHTML = tests.map(test => `
      <div class="test-card" data-id="${test.id}">
        <div class="test-card-header">
          <div>
            <h3>${escapeHtml(test.title)}</h3>
            <span class="test-subject-badge">${test.subject}</span>
          </div>
        </div>
        <div class="test-meta">
          <span><i class="fas fa-question-circle"></i> ${test.total_questions} Questions</span>
          <span><i class="fas fa-clock"></i> ${test.duration_minutes} min</span>
        </div>
        <div class="test-card-footer">
          <span class="difficulty-badge ${(test.difficulty || 'medium').toLowerCase()}">${test.difficulty || 'Medium'}</span>
          <button class="btn btn-primary" onclick="startTest('${test.id}')">Start Test</button>
        </div>
      </div>
    `).join('');
  } else {
    // Show sample tests if no actual tests
    testsGrid.innerHTML = getSampleTests();
  }
}

function getSampleTests() {
  const sampleTests = [
    { id: 'sample-1', title: 'Mathematics Practice Test', subject: 'Mathematics', total_questions: 30, duration_minutes: 60, difficulty: 'Medium' },
    { id: 'sample-2', title: 'Physics Fundamentals', subject: 'Physics', total_questions: 25, duration_minutes: 45, difficulty: 'Easy' },
    { id: 'sample-3', title: 'Chemistry Basics', subject: 'Chemistry', total_questions: 25, duration_minutes: 45, difficulty: 'Medium' },
    { id: 'sample-4', title: 'Full Length POLYCET Mock', subject: 'All', total_questions: 120, duration_minutes: 120, difficulty: 'Hard' }
  ];

  return sampleTests.map(test => `
    <div class="test-card" data-id="${test.id}">
      <div class="test-card-header">
        <div>
          <h3>${test.title}</h3>
          <span class="test-subject-badge">${test.subject}</span>
        </div>
      </div>
      <div class="test-meta">
        <span><i class="fas fa-question-circle"></i> ${test.total_questions} Questions</span>
        <span><i class="fas fa-clock"></i> ${test.duration_minutes} min</span>
      </div>
      <div class="test-card-footer">
        <span class="difficulty-badge ${test.difficulty.toLowerCase()}">${test.difficulty}</span>
        <button class="btn btn-primary" onclick="startTest('${test.id}')">Start Test</button>
      </div>
    </div>
  `).join('');
}

function filterTests() {
  const subject = document.getElementById('subject-filter').value;
  const cards = document.querySelectorAll('.test-card');
  cards.forEach(card => {
    const badge = card.querySelector('.test-subject-badge')?.textContent || '';
    card.style.display = subject === 'all' || badge === subject ? 'block' : 'none';
  });
}

// Start Test
window.startTest = async function(testId) {
  if (!state.user) {
    showToast('Please sign in to take tests', 'warning');
    navigateTo('login');
    return;
  }

  // Load test and questions
  const { data: test } = await supabase
    .from('mock_tests')
    .select('*')
    .eq('id', testId)
    .single();

  const { data: questions } = await supabase
    .from('questions')
    .select('*')
    .eq('mock_test_id', testId);

  if (test && questions?.length > 0) {
    state.currentTest = test;
    state.questions = questions;
  } else {
    // Use sample questions
    state.currentTest = {
      id: testId,
      title: testId === 'sample-1' ? 'Mathematics Practice Test' :
             testId === 'sample-2' ? 'Physics Fundamentals' :
             testId === 'sample-3' ? 'Chemistry Basics' : 'Full Length POLYCET Mock',
      subject: testId === 'sample-1' ? 'Mathematics' :
              testId === 'sample-2' ? 'Physics' :
              testId === 'sample-3' ? 'Chemistry' : 'All',
      duration_minutes: testId === 'sample-4' ? 120 : 60,
      total_questions: testId === 'sample-4' ? 30 : 20
    };
    state.questions = generateSampleQuestions(state.currentTest.subject, state.currentTest.total_questions);
  }

  state.testAnswers = {};
  state.markedQuestions = new Set();
  state.currentQuestionIndex = 0;
  state.testTimeRemaining = (state.currentTest.duration_minutes || 60) * 60;

  navigateTo('test-interface');
  initializeTestUI();
  startTimer();
};

function generateSampleQuestions(subject, count) {
  const questions = [];
  const mathQuestions = [
    { q: 'Solve for x: 2x + 5 = 13', a: '4', b: '3', c: '5', d: '6', ans: 'A', topic: 'Linear Equations' },
    { q: 'What is the value of x² - 4 when x = 3?', a: '5', b: '9', c: '7', d: '13', ans: 'A', topic: 'Algebra' },
    { q: 'Find the HCF of 24 and 36', a: '12', b: '6', c: '8', d: '4', ans: 'A', topic: 'Number Theory' },
    { q: 'What is the slope of line y = 2x + 3?', a: '2', b: '3', c: '5', d: '1', ans: 'A', topic: 'Coordinate Geometry' },
    { q: 'Calculate: 15% of 200', a: '30', b: '20', c: '25', d: '35', ans: 'A', topic: 'Percentages' }
  ];

  const physicsQuestions = [
    { q: 'What is the SI unit of force?', a: 'Newton', b: 'Joule', c: 'Watt', d: 'Pascal', ans: 'A', topic: 'Units' },
    { q: 'According to Newton\'s second law, F = ?', a: 'ma', b: 'mv', c: 'm/v', d: 'm/a', ans: 'A', topic: "Newton's Laws" },
    { q: 'What is the acceleration due to gravity on Earth?', a: '9.8 m/s²', b: '10 m/s²', c: '8.9 m/s²', d: '11.2 m/s²', ans: 'A', topic: 'Gravity' },
    { q: 'What type of lens is used to correct nearsightedness?', a: 'Concave', b: 'Convex', c: 'Plano', d: 'Biconvex', ans: 'A', topic: 'Optics' },
    { q: 'Sound travels fastest in which medium?', a: 'Solids', b: 'Liquids', c: 'Gases', d: 'Vacuum', ans: 'A', topic: 'Sound' }
  ];

  const chemistryQuestions = [
    { q: 'What is the atomic number of Carbon?', a: '6', b: '12', c: '8', d: '4', ans: 'A', topic: 'Atomic Structure' },
    { q: 'Which gas is produced when acid reacts with metal?', a: 'Hydrogen', b: 'Oxygen', c: 'Carbon dioxide', d: 'Nitrogen', ans: 'A', topic: 'Chemical Reactions' },
    { q: 'What is the chemical formula of water?', a: 'H₂O', b: 'H₂O₂', c: 'HO₂', d: 'H₃O', ans: 'A', topic: 'Molecular Formulas' },
    { q: 'Which is the most electronegative element?', a: 'Fluorine', b: 'Oxygen', c: 'Chlorine', d: 'Nitrogen', ans: 'A', topic: 'Periodic Table' },
    { q: 'What type of bond exists in NaCl?', a: 'Ionic', b: 'Covalent', c: 'Metallic', d: 'Hydrogen', ans: 'A', topic: 'Chemical Bonding' }
  ];

  const sourceQuestions = subject === 'Mathematics' ? mathQuestions :
                         subject === 'Physics' ? physicsQuestions :
                         subject === 'Chemistry' ? chemistryQuestions :
                         [...mathQuestions, ...physicsQuestions, ...chemistryQuestions];

  for (let i = 0; i < count; i++) {
    const baseQ = sourceQuestions[i % sourceQuestions.length];
    questions.push({
      id: `q-${i}`,
      question_text: baseQ.q,
      option_a: baseQ.a,
      option_b: baseQ.b,
      option_c: baseQ.c,
      option_d: baseQ.d,
      correct_answer: baseQ.ans,
      topic: baseQ.topic,
      subject: subject === 'All' ? (i % 3 === 0 ? 'Mathematics' : i % 3 === 1 ? 'Physics' : 'Chemistry') : subject
    });
  }

  return questions;
}

function initializeTestUI() {
  document.getElementById('test-title').textContent = state.currentTest?.title || 'Mock Test';
  document.getElementById('test-subject').textContent = state.currentTest?.subject || 'All';

  // Generate palette
  const paletteGrid = document.getElementById('palette-grid');
  paletteGrid.innerHTML = state.questions.map((_, i) => `
    <button class="palette-btn ${i === 0 ? 'current' : ''}" onclick="goToQuestion(${i})">${i + 1}</button>
  `).join('');

  // Show first question
  showQuestion(0);
}

function showQuestion(index) {
  if (index < 0 || index >= state.questions.length) return;

  state.currentQuestionIndex = index;
  const q = state.questions[index];
  const answered = state.testAnswers[q.id];

  document.getElementById('question-number').textContent = `Q. ${index + 1}`;
  document.getElementById('question-topic').textContent = q.topic || q.subject;
  document.getElementById('question-text').textContent = q.question_text;
  document.getElementById('question-progress').textContent = `${index + 1} / ${state.questions.length}`;

  // Update mark button
  const markBtn = document.getElementById('mark-review');
  markBtn.classList.toggle('active', state.markedQuestions.has(q.id));
  markBtn.innerHTML = state.markedQuestions.has(q.id)
    ? '<i class="fas fa-bookmark"></i> Marked'
    : '<i class="far fa-bookmark"></i> Mark for Review';

  // Show options
  const optionsContainer = document.getElementById('question-options');
  optionsContainer.innerHTML = ['A', 'B', 'C', 'D'].map(opt => `
    <div class="option ${answered === opt ? 'selected' : ''}" onclick="selectOption('${opt}')">
      <span class="option-label">${opt}</span>
      <span class="option-text">${escapeHtml(q[`option_${opt.toLowerCase()}`])}</span>
    </div>
  `).join('');

  // Update palette
  document.querySelectorAll('.palette-btn').forEach((btn, i) => {
    btn.classList.remove('current');
    const qId = state.questions[i].id;
    btn.classList.toggle('answered', state.testAnswers[qId] !== undefined);
    btn.classList.toggle('marked', state.markedQuestions.has(qId));
    if (i === index) btn.classList.add('current');
  });
}

window.selectOption = function(option) {
  const q = state.questions[state.currentQuestionIndex];
  state.testAnswers[q.id] = option;
  showQuestion(state.currentQuestionIndex);
};

window.goToQuestion = function(index) {
  showQuestion(index);
};

function prevQuestion() {
  if (state.currentQuestionIndex > 0) {
    showQuestion(state.currentQuestionIndex - 1);
  }
}

function nextQuestion() {
  if (state.currentQuestionIndex < state.questions.length - 1) {
    showQuestion(state.currentQuestionIndex + 1);
  }
}

function toggleMarkReview() {
  const q = state.questions[state.currentQuestionIndex];
  if (state.markedQuestions.has(q.id)) {
    state.markedQuestions.delete(q.id);
  } else {
    state.markedQuestions.add(q.id);
  }
  showQuestion(state.currentQuestionIndex);
}

function startTimer() {
  if (state.testTimer) clearInterval(state.testTimer);

  state.testTimer = setInterval(() => {
    if (state.testTimeRemaining <= 0) {
      clearInterval(state.testTimer);
      submitTest();
      return;
    }

    state.testTimeRemaining--;
    const hours = Math.floor(state.testTimeRemaining / 3600);
    const minutes = Math.floor((state.testTimeRemaining % 3600) / 60);
    const seconds = state.testTimeRemaining % 60;

    document.getElementById('timer-display').textContent =
      `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }, 1000);
}

function pauseTest() {
  if (state.testTimer) {
    clearInterval(state.testTimer);
    showToast('Test paused', 'warning');
  } else {
    startTimer();
    showToast('Test resumed', 'success');
  }
}

async function submitTest() {
  if (state.testTimer) clearInterval(state.testTimer);

  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  const subjectScores = { Mathematics: { correct: 0, total: 0 }, Physics: { correct: 0, total: 0 }, Chemistry: { correct: 0, total: 0 } };

  state.questions.forEach(q => {
    const answer = state.testAnswers[q.id];
    if (!answer) {
      unanswered++;
    } else if (answer === q.correct_answer) {
      correct++;
      if (subjectScores[q.subject]) {
        subjectScores[q.subject].correct++;
        subjectScores[q.subject].total++;
      }
    } else {
      wrong++;
      if (subjectScores[q.subject]) {
        subjectScores[q.subject].total++;
      }
    }
  });

  const percentage = Math.round((correct / state.questions.length) * 100);

  // Calculate subject percentages
  const subjectAnalysis = {};
  Object.entries(subjectScores).forEach(([subject, data]) => {
    if (data.total > 0) {
      subjectAnalysis[subject] = Math.round((data.correct / data.total) * 100);
    }
  });

  // Save result
  if (state.user) {
    await supabase.from('test_results').insert([{
      user_id: state.user.id,
      mock_test_id: state.currentTest?.id,
      total_questions: state.questions.length,
      correct_answers: correct,
      wrong_answers: wrong,
      unanswered,
      score: correct,
      percentage,
      subject_scores: subjectAnalysis,
      answers: state.testAnswers
    }]);

    // Update profile stats
    const { data: profile } = await supabase
      .from('profiles')
      .select('total_tests_taken, study_streak, last_study_date')
      .eq('id', state.user.id)
      .single();

    if (profile) {
      const today = new Date().toDateString();
      const lastStudy = profile.last_study_date ? new Date(profile.last_study_date).toDateString() : null;
      let newStreak = profile.study_streak || 0;

      if (lastStudy !== today) {
        const yesterday = new Date(Date.now() - 86400000).toDateString();
        if (lastStudy === yesterday) {
          newStreak++;
        } else {
          newStreak = 1;
        }
      }

      await supabase.from('profiles').update({
        total_tests_taken: (profile.total_tests_taken || 0) + 1,
        study_streak: newStreak,
        last_study_date: new Date().toISOString()
      }).eq('id', state.user.id);
    }
  }

  // Show results
  showTestResults(correct, wrong, unanswered, percentage, subjectAnalysis);
}

function showTestResults(correct, wrong, unanswered, percentage, subjectAnalysis) {
  navigateTo('test-results');

  // Update score display
  document.getElementById('score-percentage').textContent = `${percentage}%`;
  document.getElementById('score-correct').textContent = correct;
  document.getElementById('score-wrong').textContent = wrong;
  document.getElementById('score-skipped').textContent = unanswered;

  // Update score circle
  const scoreArc = document.getElementById('score-arc');
  const circumference = 283;
  const offset = circumference - (percentage / 100) * circumference;
  scoreArc.style.strokeDashoffset = offset;

  // Update subject bars
  ['Mathematics', 'Physics', 'Chemistry'].forEach(subject => {
    const score = subjectAnalysis[subject] || 0;
    const bar = document.getElementById(`${subject.toLowerCase()}-bar`);
    const scoreEl = document.getElementById(`${subject.toLowerCase()}-score`);
    if (bar) bar.style.width = `${score}%`;
    if (scoreEl) scoreEl.textContent = `${score}%`;
  });

  // Update results icon based on performance
  const resultsIcon = document.getElementById('results-icon');
  if (percentage >= 80) {
    resultsIcon.className = 'results-icon success';
    document.getElementById('results-title').textContent = 'Excellent Work!';
  } else if (percentage >= 60) {
    resultsIcon.className = 'results-icon';
    document.getElementById('results-title').textContent = 'Good Performance!';
  } else {
    resultsIcon.className = 'results-icon warning';
    document.getElementById('results-title').textContent = 'Keep Practicing!';
  }
}

// Previous Papers
async function loadPreviousPapers() {
  const { data: papers } = await supabase
    .from('previous_papers')
    .select('*')
    .order('year', { ascending: false });

  const papersGrid = document.getElementById('papers-grid');
  if (papers && papers.length > 0) {
    papersGrid.innerHTML = papers.map(paper => `
      <div class="paper-card">
        <h3>POLYCET ${paper.year}</h3>
        <p>${paper.title}</p>
        <div class="paper-actions" style="margin-top: 1rem; display: flex; gap: 0.5rem;">
          <button class="btn btn-outline" onclick="window.open('${paper.pdf_url}', '_blank')">
            <i class="fas fa-file-pdf"></i> Paper
          </button>
          ${paper.solutions_url ? `<button class="btn btn-primary" onclick="window.open('${paper.solutions_url}', '_blank')">
            <i class="fas fa-check"></i> Solutions
          </button>` : ''}
        </div>
      </div>
    `).join('');
  } else {
    // Sample papers
    papersGrid.innerHTML = [2024, 2023, 2022, 2021, 2020].map(year => `
      <div class="paper-card">
        <h3>POLYCET ${year}</h3>
        <p>Telangana POLYCET ${year} Question Paper</p>
        <div class="paper-actions" style="margin-top: 1rem; display: flex; gap: 0.5rem;">
          <button class="btn btn-outline">
            <i class="fas fa-download"></i> Paper
          </button>
          <button class="btn btn-primary">
            <i class="fas fa-check"></i> Solutions
          </button>
        </div>
      </div>
    `).join('');
  }
}

function filterPapers() {
  const year = document.getElementById('year-filter').value;
  const search = document.getElementById('papers-search').value.toLowerCase();
  const cards = document.querySelectorAll('.paper-card');
  cards.forEach(card => {
    const cardYear = card.querySelector('h3')?.textContent.match(/\d{4}/)?.[0] || '';
    const title = card.querySelector('p')?.textContent.toLowerCase() || '';
    const matchesYear = year === 'all' || cardYear === year;
    const matchesSearch = title.includes(search);
    card.style.display = matchesYear && matchesSearch ? 'block' : 'none';
  });
}

// Study Materials
async function loadStudyMaterials() {
  const { data: materials } = await supabase
    .from('study_materials')
    .select('*');

  const materialsGrid = document.getElementById('materials-grid');
  if (materials && materials.length > 0) {
    materialsGrid.innerHTML = materials.map(mat => `
      <div class="material-card" data-id="${mat.id}" data-subject="${mat.subject}" data-category="${mat.category}">
        <h3>${escapeHtml(mat.title)}</h3>
        <p>${escapeHtml(mat.description || '')}</p>
        <div style="margin-top: 1rem; display: flex; justify-content: space-between; align-items: center;">
          <span class="test-subject-badge">${mat.subject}</span>
          <button class="btn btn-primary btn-sm" onclick="viewMaterial('${mat.id}')">View</button>
        </div>
      </div>
    `).join('');
  } else {
    // Sample materials
    const sampleMaterials = [
      { id: 'm1', title: 'Mathematics Formula Sheet', subject: 'Mathematics', category: 'formula_sheet', description: 'Complete formulas for POLYCET Math' },
      { id: 'm2', title: 'Physics Quick Revision Notes', subject: 'Physics', category: 'quick_revision', description: 'Key concepts and diagrams' },
      { id: 'm3', title: 'Chemistry Reaction Mechanisms', subject: 'Chemistry', category: 'notes', description: 'Important reactions and equations' },
      { id: 'm4', title: 'Calculus Short Notes', subject: 'Mathematics', category: 'short_notes', description: 'Derivatives and integrals summary' },
      { id: 'm5', title: 'Mechanics Problem Solving', subject: 'Physics', category: 'notes', description: 'Problem solving techniques' },
      { id: 'm6', title: 'Organic Chemistry Flowcharts', subject: 'Chemistry', category: 'quick_revision', description: 'Reaction flowcharts' }
    ];

    materialsGrid.innerHTML = sampleMaterials.map(mat => `
      <div class="material-card" data-id="${mat.id}" data-subject="${mat.subject}" data-category="${mat.category}">
        <h3>${mat.title}</h3>
        <p>${mat.description}</p>
        <div style="margin-top: 1rem; display: flex; justify-content: space-between; align-items: center;">
          <span class="test-subject-badge">${mat.subject}</span>
          <button class="btn btn-primary btn-sm" onclick="viewMaterial('${mat.id}')">View</button>
        </div>
      </div>
    `).join('');
  }
}

window.viewMaterial = function(materialId) {
  openModal('Material Viewer', `<div class="material-viewer-content">Loading material content...</div>`);
};

function filterMaterials(category) {
  document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.filter-tab[data-category="${category}"]`)?.classList.add('active');

  const cards = document.querySelectorAll('.material-card');
  cards.forEach(card => {
    const cardCategory = card.dataset.category;
    card.style.display = category === 'all' || cardCategory === category ? 'block' : 'none';
  });
}

function filterMaterialsBySubject(subject) {
  document.querySelectorAll('.subject-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.subject-tab[data-subject="${subject}"]`)?.classList.add('active');

  const cards = document.querySelectorAll('.material-card');
  cards.forEach(card => {
    const cardSubject = card.dataset.subject;
    card.style.display = subject === 'all' || cardSubject === subject ? 'block' : 'none';
  });
}

// Notifications
async function loadNotifications() {
  const { data: notifications } = await supabase
    .from('notifications')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  const notificationsList = document.getElementById('notifications-list');
  const dashboardNotifications = document.getElementById('dashboard-notifications');

  if (notifications && notifications.length > 0) {
    const html = notifications.map(n => `
      <div class="notification-card" data-type="${n.type}">
        <div class="notification-icon ${n.type}"><i class="fas fa-${getNotificationIcon(n.type)}"></i></div>
        <div class="notification-content">
          <h4>${escapeHtml(n.title)}</h4>
          <p>${escapeHtml(n.message)}</p>
          <span class="notification-meta">${new Date(n.created_at).toLocaleDateString()}</span>
        </div>
      </div>
    `).join('');

    notificationsList.innerHTML = html;
    if (dashboardNotifications) {
      dashboardNotifications.innerHTML = html;
    }
  } else {
    const sampleHtml = getSampleNotifications();
    notificationsList.innerHTML = sampleHtml;
    if (dashboardNotifications) {
      dashboardNotifications.innerHTML = sampleHtml;
    }
  }
}

function getNotificationIcon(type) {
  const icons = {
    'exam': 'calendar-alt',
    'hall_ticket': 'id-card',
    'result': 'chart-line',
    'announcement': 'bullhorn',
    'general': 'info-circle'
  };
  return icons[type] || 'bell';
}

function getSampleNotifications() {
  return `
    <div class="notification-card" data-type="exam">
      <div class="notification-icon exam"><i class="fas fa-calendar-alt"></i></div>
      <div class="notification-content">
        <h4>POLYCET 2024 Exam Date Announced</h4>
        <p>The exam is scheduled for June 15, 2024. Start your preparation today!</p>
        <span class="notification-meta">2 days ago</span>
      </div>
    </div>
    <div class="notification-card" data-type="hall_ticket">
      <div class="notification-icon hall_ticket"><i class="fas fa-id-card"></i></div>
      <div class="notification-content">
        <h4> Hall Tickets Available</h4>
        <p>Download your hall ticket from the official website.</p>
        <span class="notification-meta">1 week ago</span>
      </div>
    </div>
    <div class="notification-card" data-type="announcement">
      <div class="notification-icon announcement"><i class="fas fa-bullhorn"></i></div>
      <div class="notification-content">
        <h4>New Mock Tests Added</h4>
        <p>Practice with latest pattern mock tests for better preparation.</p>
        <span class="notification-meta">2 weeks ago</span>
      </div>
    </div>
  `;
}

function filterNotifications(type) {
  document.querySelectorAll('.notif-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.notif-tab[data-type="${type}"]`)?.classList.add('active');

  const cards = document.querySelectorAll('.notification-card');
  cards.forEach(card => {
    const cardType = card.dataset.type;
    card.style.display = type === 'all' || cardType === type ? 'flex' : 'none';
  });
}

// Leaderboard
async function loadLeaderboard(period = 'weekly') {
  document.querySelectorAll('.lb-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.lb-tab[data-period="${period}"]`)?.classList.add('active');

  const { data: leaderboardData } = await supabase
    .from('leaderboard')
    .select('*, profiles(name, avatar_url)')
    .order('total_score', { ascending: false })
    .limit(20);

  const tbody = document.getElementById('leaderboard-body');

  if (leaderboardData && leaderboardData.length > 0) {
    // Update podium
    const top3 = leaderboardData.slice(0, 3);
    if (top3[0]) {
      document.getElementById('first-name').textContent = top3[0].profiles?.name || 'User';
      document.getElementById('first-score').textContent = `${top3[0].total_score}%`;
    }
    if (top3[1]) {
      document.getElementById('second-name').textContent = top3[1].profiles?.name || 'User';
      document.getElementById('second-score').textContent = `${top3[1].total_score}%`;
    }
    if (top3[2]) {
      document.getElementById('third-name').textContent = top3[2].profiles?.name || 'User';
      document.getElementById('third-score').textContent = `${top3[2].total_score}%`;
    }

    // Update table
    tbody.innerHTML = leaderboardData.map((entry, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${entry.profiles?.name || 'User'}</td>
        <td>${entry.total_score}%</td>
        <td>${entry.weekly_score || 0}</td>
        <td><i class="fas fa-fire"></i> ${entry.rank || 0}</td>
      </tr>
    `).join('');
  } else {
    // Sample leaderboard
    tbody.innerHTML = getSampleLeaderboard();
  }
}

function getSampleLeaderboard() {
  const sampleUsers = [
    { name: 'Rahul Kumar', score: 95, tests: 12, streak: 7 },
    { name: 'Priya Sharma', score: 92, tests: 10, streak: 5 },
    { name: 'Arun Reddy', score: 89, tests: 8, streak: 3 },
    { name: 'Sneha Patel', score: 87, tests: 15, streak: 10 },
    { name: 'Vikram Singh', score: 85, tests: 6, streak: 2 }
  ];

  document.getElementById('first-name').textContent = sampleUsers[0].name;
  document.getElementById('first-score').textContent = `${sampleUsers[0].score}%`;
  document.getElementById('second-name').textContent = sampleUsers[1].name;
  document.getElementById('second-score').textContent = `${sampleUsers[1].score}%`;
  document.getElementById('third-name').textContent = sampleUsers[2].name;
  document.getElementById('third-score').textContent = `${sampleUsers[2].score}%`;

  return sampleUsers.map((user, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${user.name}</td>
      <td>${user.score}%</td>
      <td>${user.tests}</td>
      <td><i class="fas fa-fire"></i> ${user.streak}</td>
    </tr>
  `).join('');
}

// Profile
async function loadTestHistory() {
  if (!state.user) return;

  const { data: results } = await supabase
    .from('test_results')
    .select('*, mock_tests(title)')
    .eq('user_id', state.user.id)
    .order('completed_at', { ascending: false });

  const historyList = document.getElementById('test-history-list');
  if (results && results.length > 0) {
    historyList.innerHTML = results.map(r => `
      <div class="history-item">
        <div class="history-header">
          <span>${r.mock_tests?.title || 'Practice Test'}</span>
          <span class="history-score">${r.percentage}%</span>
        </div>
        <div class="history-meta">
          <span>${r.correct_answers}/${r.total_questions} correct</span>
          <span>${new Date(r.completed_at).toLocaleDateString()}</span>
        </div>
      </div>
    `).join('');
  }
}

async function loadUserNotes() {
  if (!state.user) return;

  const { data: notes } = await supabase
    .from('user_notes')
    .select('*')
    .eq('user_id', state.user.id)
    .order('created_at', { ascending: false });

  const notesList = document.getElementById('user-notes-list');
  if (notes && notes.length > 0) {
    notesList.innerHTML = notes.map(note => `
      <div class="note-card">
        <h4>${escapeHtml(note.title)}</h4>
        <p>${escapeHtml(note.content?.substring(0, 100))}...</p>
        <span class="note-meta">${note.subject} - ${new Date(note.created_at).toLocaleDateString()}</span>
      </div>
    `).join('');
  }
}

async function loadBookmarks() {
  if (!state.user) return;

  const { data: bookmarks } = await supabase
    .from('bookmarks')
    .select('*, study_materials(*)')
    .eq('user_id', state.user.id);

  const bookmarksList = document.getElementById('bookmarks-list');
  if (bookmarks && bookmarks.length > 0) {
    bookmarksList.innerHTML = bookmarks.map(b => `
      <div class="bookmark-card">
        <h4>${b.study_materials?.title || 'Material'}</h4>
        <p>${b.study_materials?.subject}</p>
      </div>
    `).join('');
  }
}

function switchProfileTab(tab) {
  document.querySelectorAll('.profile-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.profile-tab[data-tab="${tab}"]`)?.classList.add('active');

  document.querySelectorAll('.profile-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`profile-${tab}`)?.classList.remove('hidden');
}

async function updateProfile(e) {
  e.preventDefault();
  const name = document.getElementById('edit-name').value;

  const { error } = await supabase
    .from('profiles')
    .update({ name })
    .eq('id', state.user.id);

  if (error) {
    showToast('Failed to update profile', 'error');
    return;
  }

  state.profile.name = name;
  document.getElementById('nav-username').textContent = name;
  document.getElementById('profile-name').textContent = name;
  showToast('Profile updated!', 'success');
}

// Admin Panel
async function loadAdminData() {
  if (!state.isAdmin) return;

  // Load stats
  const { count: usersCount } = await supabase.from('profiles').select('*', { count: 'exact', head: true });
  const { count: testsCount } = await supabase.from('mock_tests').select('*', { count: 'exact', head: true });
  const { count: questionsCount } = await supabase.from('questions').select('*', { count: 'exact', head: true });
  const { count: papersCount } = await supabase.from('previous_papers').select('*', { count: 'exact', head: true });

  document.getElementById('admin-total-users').textContent = usersCount || 0;
  document.getElementById('admin-total-tests').textContent = testsCount || 0;
  document.getElementById('admin-total-questions').textContent = questionsCount || 0;
  document.getElementById('admin-total-papers').textContent = papersCount || 0;
}

function switchAdminTab(section) {
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.admin-tab[data-section="${section}"]`)?.classList.add('active');

  document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`admin-${section}`)?.classList.add('active');
}

// Modal
function openModal(title, content) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = content;
  document.getElementById('generic-modal').classList.add('open');
}

function closeModal() {
  document.getElementById('generic-modal').classList.remove('open');
}

// Toast
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'exclamation-triangle'} toast-icon"></i>
    <span class="toast-message">${escapeHtml(message)}</span>
    <button class="toast-close" onclick="this.parentElement.remove()"><i class="fas fa-times"></i></button>
  `;
  container.appendChild(toast);

  setTimeout(() => toast.remove(), 5000);
}

// Utility
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Make functions available globally
window.startTest = startTest;
window.selectOption = selectOption;
window.goToQuestion = goToQuestion;
window.viewMaterial = viewMaterial;
