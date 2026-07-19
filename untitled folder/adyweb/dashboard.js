// ===========================
// adyweb DASHBOARD — API INTEGRATION
// ===========================

// --- Utility Functions ---
function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// CAPTCHA State
let captchaResult = 0;

function generateCaptcha() {
    const num1 = Math.floor(Math.random() * 10) + 1;
    const num2 = Math.floor(Math.random() * 10) + 1;
    captchaResult = num1 + num2;
    const captchaQ = document.getElementById('captchaQuestion');
    if (captchaQ) captchaQ.textContent = `${num1} + ${num2} = ?`;
    const captchaA = document.getElementById('captchaAnswer');
    if (captchaA) captchaA.value = '';
}

// Token Auth Helpers
function getAuthHeaders() {
    const token = sessionStorage.getItem('adyweb_token');
    return {
        'Content-Type': 'application/json',
        'Authorization': token ? `Bearer ${token}` : ''
    };
}

async function apiCall(endpoint, options = {}) {
    options.headers = {
        ...getAuthHeaders(),
        ...options.headers
    };
    try {
        const response = await fetch(endpoint, options);
        if (response.status === 401 || response.status === 403) {
            // Logged out / unauthorized
            sessionStorage.clear();
            showLoginScreen();
            throw new Error('Session expired or unauthorized');
        }
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Server request failed');
        }
        return data;
    } catch (error) {
        console.error(`API Call error [${endpoint}]:`, error);
        throw error;
    }
}

// --- Init & UI State Handling ---
const loginOverlay = document.getElementById('loginOverlay');
const dashboardWrapper = document.getElementById('dashboardWrapper');
let currentUser = null;

document.addEventListener('DOMContentLoaded', () => {
    let isLoginMode = true; // Default to login mode
    const authTitle = document.getElementById('authTitle');
    const authSubtitle = document.getElementById('authSubtitle');
    const toggleLoginModeBtn = document.getElementById('toggleLoginMode');
    const nameInputsRow = document.getElementById('nameInputsRow');
    const termsGroup = document.getElementById('termsGroup');
    const captchaGroup = document.getElementById('captchaGroup');
    const authSubmitBtn = document.getElementById('authSubmitBtn');
    const authDividerText = document.getElementById('authDividerText');
    const passwordInput = document.getElementById('password');

    // Switch between Login and Create Account
    const setupAuthMode = (loginMode) => {
        isLoginMode = loginMode;
        const loginError = document.getElementById('loginError');
        if (loginError) loginError.style.display = 'none';

        if (isLoginMode) {
            authTitle.textContent = 'Log in';
            authSubtitle.innerHTML = 'Don\'t have an account? <a href="#" id="toggleLoginModeInner">Create one</a>';
            nameInputsRow.style.display = 'none';
            termsGroup.style.display = 'none';
            captchaGroup.style.display = 'none';
            authSubmitBtn.textContent = 'Log in';
            authDividerText.textContent = 'Or log in with';
            document.getElementById('firstName').removeAttribute('required');
            document.getElementById('lastName').removeAttribute('required');
            document.getElementById('captchaAnswer').removeAttribute('required');
        } else {
            authTitle.textContent = 'Create an account';
            authSubtitle.innerHTML = 'Already have an account? <a href="#" id="toggleLoginModeInner">Log in</a>';
            nameInputsRow.style.display = 'flex';
            termsGroup.style.display = 'flex';
            captchaGroup.style.display = 'block';
            authSubmitBtn.textContent = 'Create account';
            authDividerText.textContent = 'Or register with';
            document.getElementById('firstName').setAttribute('required', 'true');
            document.getElementById('lastName').setAttribute('required', 'true');
            document.getElementById('captchaAnswer').setAttribute('required', 'true');
            generateCaptcha();
        }

        // Add handler for dynamic anchor links in the subtitle
        document.getElementById('toggleLoginModeInner').addEventListener('click', (e) => {
            e.preventDefault();
            setupAuthMode(!isLoginMode);
        });
    };

    // Toggle button in header/footer
    if (toggleLoginModeBtn) {
        toggleLoginModeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            setupAuthMode(!isLoginMode);
        });
    }

    // Toggle password visibility
    const togglePassBtn = document.getElementById('togglePassword');
    if (togglePassBtn) {
        togglePassBtn.addEventListener('click', () => {
            passwordInput.type = passwordInput.type === 'password' ? 'text' : 'password';
        });
    }

    // Auth submit (Login / Register)
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const loginError = document.getElementById('loginError');
            const errorText = loginError.querySelector('span');

            const email = document.getElementById('email').value;
            const password = passwordInput.value;

            try {
                if (isLoginMode) {
                    // --- API Login Request ---
                    const result = await apiCall('/api/auth/login', {
                        method: 'POST',
                        body: JSON.stringify({ email, password })
                    });
                    successLogin(result.token, result.user);
                } else {
                    // --- Registration (Inscription) Mode ---
                    // 1. Enforce Terms Check
                    if (!document.getElementById('termsCheck').checked) {
                        errorText.textContent = 'You must agree to the Terms & Conditions.';
                        loginError.style.display = 'flex';
                        return;
                    }
                    
                    // 2. Validate CAPTCHA
                    const captchaAns = parseInt(document.getElementById('captchaAnswer').value);
                    if (captchaAns !== captchaResult) {
                        errorText.textContent = 'Incorrect security check. Solve the math problem again.';
                        loginError.style.display = 'flex';
                        generateCaptcha();
                        return;
                    }

                    const firstName = document.getElementById('firstName').value;
                    const lastName = document.getElementById('lastName').value;
                    const phone = document.getElementById('phone') ? document.getElementById('phone').value : '';

                    const result = await apiCall('/api/auth/register', {
                        method: 'POST',
                        body: JSON.stringify({ email, password, firstName, lastName, phone })
                    });
                    successLogin(result.token, result.user);
                }
            } catch (err) {
                errorText.textContent = err.message || 'Authentication failed. Please try again.';
                loginError.style.display = 'flex';
                passwordInput.value = '';
            }
        });
    }

    // Social Button simulation (logs in as user role client/customer)
    document.querySelectorAll('.btn-social').forEach(btn => {
        btn.addEventListener('click', () => {
            const originalText = btn.innerHTML;
            btn.innerHTML = 'Connecting...';
            btn.style.opacity = '0.7';
            btn.style.pointerEvents = 'none';
            
            setTimeout(async () => {
                btn.innerHTML = originalText;
                btn.style.opacity = '1';
                btn.style.pointerEvents = 'auto';
                
                // For demo/quick-social auth: register a dummy social user or log in
                try {
                    const result = await apiCall('/api/auth/login', {
                        method: 'POST',
                        body: JSON.stringify({ email: 'client@adyweb.com', password: 'clientpassword' })
                    }).catch(async () => {
                        // Register if not exist
                        return await apiCall('/api/auth/register', {
                            method: 'POST',
                            body: JSON.stringify({
                                email: 'client@adyweb.com',
                                password: 'clientpassword',
                                firstName: 'Guest',
                                lastName: 'Client',
                                phone: '+91 99999 99999'
                            })
                        });
                    });
                    successLogin(result.token, result.user);
                } catch (err) {
                    alert('Social login simulation failed: ' + err.message);
                }
            }, 1000);
        });
    });

    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            sessionStorage.clear();
            location.reload();
        });
    }

    // Sidebar toggle (mobile navigation)
    const sidebarToggle = document.getElementById('sidebarToggle');
    if (sidebarToggle) {
        sidebarToggle.addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('open');
        });
    }

    // Tab navigation switching
    document.querySelectorAll('.sidebar-link[data-tab]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = link.getAttribute('data-tab');

            document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
            link.classList.add('active');

            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            const tabEl = document.getElementById(`tab-${tab}`);
            if (tabEl) tabEl.classList.add('active');

            const sidebar = document.getElementById('sidebar');
            if (sidebar) sidebar.classList.remove('open');
        });
    });

    // Owner Form: Add Project
    const projectForm = document.getElementById('projectForm');
    if (projectForm) {
        projectForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const client = document.getElementById('clientName').value;
            const plan = document.getElementById('projectPlan').value;
            const status = document.getElementById('projectStatus').value;
            const amount = document.getElementById('projectAmount').value;

            try {
                await apiCall('/api/projects', {
                    method: 'POST',
                    body: JSON.stringify({ client, plan, status, amount })
                });
                projectForm.reset();
                initializeDashboard();
            } catch (err) {
                alert('Failed to log project: ' + err.message);
            }
        });
    }

    // Owner Form: Add Inquiry
    const inquiryForm = document.getElementById('inquiryForm');
    if (inquiryForm) {
        inquiryForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('inquiryName').value;
            const phone = document.getElementById('inquiryPhone').value;
            const notes = document.getElementById('inquiryNotes').value;

            try {
                await apiCall('/api/inquiries', {
                    method: 'POST',
                    body: JSON.stringify({ name, phone, notes })
                });
                inquiryForm.reset();
                initializeDashboard();
            } catch (err) {
                alert('Failed to log inquiry: ' + err.message);
            }
        });
    }

    // Customer Form: Submit Support Ticket
    const supportTicketForm = document.getElementById('supportTicketForm');
    if (supportTicketForm) {
        supportTicketForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const notes = document.getElementById('ticketNotes').value;
            const phone = document.getElementById('ticketClientPhone').value;
            const clientName = document.getElementById('ticketClientName').value;
            const supportMessage = document.getElementById('supportMessage');

            try {
                await apiCall('/api/tickets', {
                    method: 'POST',
                    body: JSON.stringify({ clientName, phone, notes })
                });
                supportTicketForm.reset();
                if (currentUser) {
                    document.getElementById('ticketClientName').value = `${currentUser.firstName} ${currentUser.lastName}`;
                }
                supportMessage.textContent = '✓ Support ticket logged successfully! We will contact you shortly.';
                supportMessage.className = 'settings-note success';
                
                // Reload ticket log tables
                const tickets = await apiCall('/api/tickets');
                renderTicketsList(tickets);
                
                setTimeout(() => supportMessage.textContent = '', 4000);
            } catch (err) {
                supportMessage.textContent = '✕ Failed to submit ticket: ' + err.message;
                supportMessage.className = 'settings-note error';
            }
        });
    }
    
    // Settings: Save Profile
    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
        profileForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const msg = document.getElementById('profileMessage');
            const name = document.getElementById('profileName').value;
            const email = document.getElementById('profileEmail').value;
            const phone = document.getElementById('profilePhone').value;

            try {
                const response = await apiCall('/api/profile', {
                    method: 'POST',
                    body: JSON.stringify({ name, email, phone })
                });
                currentUser = response.user;
                msg.textContent = '✓ Profile updated successfully!';
                msg.className = 'settings-note success';
                initializeDashboard();
                setTimeout(() => msg.textContent = '', 3000);
            } catch (err) {
                msg.textContent = '✕ Profile update failed: ' + err.message;
                msg.className = 'settings-note error';
            }
        });
    }

    // Settings: Change Password
    const changePasswordForm = document.getElementById('changePasswordForm');
    if (changePasswordForm) {
        changePasswordForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const msg = document.getElementById('passMessage');
            const currentPassword = document.getElementById('currentPass').value;
            const newPassword = document.getElementById('newPass').value;

            try {
                await apiCall('/api/change-password', {
                    method: 'POST',
                    body: JSON.stringify({ currentPassword, newPassword })
                });
                msg.textContent = '✓ Password changed successfully!';
                msg.className = 'settings-note success';
                changePasswordForm.reset();
                setTimeout(() => msg.textContent = '', 3000);
            } catch (err) {
                msg.textContent = '✕ ' + err.message;
                msg.className = 'settings-note error';
            }
        });
    }

    // Clear local cache button fallback
    const clearDataBtn = document.getElementById('clearDataBtn');
    if (clearDataBtn) {
        clearDataBtn.addEventListener('click', () => {
            if (confirm('Clear local session token and logout?')) {
                sessionStorage.clear();
                location.reload();
            }
        });
    }

    // Check if token exists in session
    const token = sessionStorage.getItem('adyweb_token');
    if (token) {
        showDashboardScreen();
        initializeDashboard();
    } else {
        showLoginScreen();
        setupAuthMode(true); // Default to login mode on load!
    }
});

function showLoginScreen() {
    if (loginOverlay) loginOverlay.style.display = 'flex';
    if (dashboardWrapper) dashboardWrapper.style.display = 'none';
    generateCaptcha();
}

function showDashboardScreen() {
    if (loginOverlay) loginOverlay.style.display = 'none';
    if (dashboardWrapper) dashboardWrapper.style.display = 'flex';
}

function successLogin(token, user) {
    sessionStorage.setItem('adyweb_token', token);
    currentUser = user;
    
    // --- Visual Glitch Fix ---
    // Update body's user role attribute so CSS properly hides tabs
    document.body.setAttribute('data-user-role', user.role);

    // Switch sidebar links classes automatically to matching active states
    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    
    if (user.role === 'owner') {
        const overviewLink = document.querySelector('.sidebar-link[data-tab="overview"]');
        if (overviewLink) overviewLink.classList.add('active');
        const tabOverview = document.getElementById('tab-overview');
        if (tabOverview) tabOverview.classList.add('active');
    } else {
        const portalLink = document.querySelector('.sidebar-link[data-tab="client-portal"]');
        if (portalLink) portalLink.classList.add('active');
        const tabPortal = document.getElementById('tab-client-portal');
        if (tabPortal) tabPortal.classList.add('active');
    }

    showDashboardScreen();
    initializeDashboard();
}

// --- Data Fetching and Interface Population ---
async function initializeDashboard() {
    try {
        // Fetch current user details if not cached
        if (!currentUser) {
            currentUser = await apiCall('/api/auth/me');
        }

        // Set role display layout variables
        document.body.setAttribute('data-user-role', currentUser.role);

        // Update greeting
        const fullName = `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || 'User';
        const topGreeting = document.getElementById('topbarUserGreeting');
        if (topGreeting) topGreeting.textContent = currentUser.role === 'owner' ? `${fullName} (Admin)` : fullName;
        const topAvatar = document.getElementById('topbarAvatar');
        if (topAvatar) topAvatar.textContent = (currentUser.firstName || 'U').substring(0, 2).toUpperCase();

        // Update profile form details
        const profName = document.getElementById('profileName');
        const profEmail = document.getElementById('profileEmail');
        const profPhone = document.getElementById('profilePhone');
        if (profName) profName.value = fullName;
        if (profEmail) profEmail.value = currentUser.email || '';
        if (profPhone) profPhone.value = currentUser.phone || '';

        // If Customer: set support ticket contact fields
        const tName = document.getElementById('ticketClientName');
        const tPhone = document.getElementById('ticketClientPhone');
        if (tName) tName.value = fullName;
        if (tPhone && currentUser.phone) tPhone.value = currentUser.phone;

        // Fetch and display dashboard modules based on Role
        if (currentUser.role === 'owner') {
            await loadAdminModules();
        } else {
            await loadClientModules();
        }
    } catch (err) {
        console.error('Initialization error:', err);
    }
}

// Load Administrator Modules
async function loadAdminModules() {
    try {
        const projects = await apiCall('/api/projects');
        const inquiries = await apiCall('/api/inquiries');
        const activity = await apiCall('/api/activity');

        // Statistics counters
        const revenue = projects.filter(p => p.status === 'Completed').reduce((sum, p) => sum + (p.amount || 0), 0);
        const inProgress = projects.filter(p => p.status === 'In Progress').length;
        
        const totProjects = document.getElementById('totalProjects');
        const totInquiries = document.getElementById('totalInquiries');
        const totRevenue = document.getElementById('totalRevenue');
        const progProjects = document.getElementById('inProgress');
        
        if (totProjects) totProjects.textContent = projects.length;
        if (totInquiries) totInquiries.textContent = inquiries.length;
        if (totRevenue) totRevenue.textContent = '₹' + revenue.toLocaleString('en-IN');
        if (progProjects) progProjects.textContent = inProgress;

        renderProjectsTable(projects);
        renderInquiriesTable(inquiries);
        renderActivityList(activity);
    } catch (err) {
        console.error('Failed to load admin logs:', err);
    }
}

// Load Customer Modules
async function loadClientModules() {
    try {
        const projects = await apiCall('/api/projects');
        const tickets = await apiCall('/api/tickets');

        // Populate client portal stats
        const clientGreeting = document.getElementById('clientPortalGreeting');
        if (clientGreeting) clientGreeting.textContent = `Welcome, ${currentUser.firstName || 'Client'}`;

        const clientPlan = document.getElementById('clientPlanName');
        const clientStatus = document.getElementById('clientProjectStatus');
        const clientPaid = document.getElementById('clientPaidAmount');

        // Find matches for active project
        if (projects && projects.length > 0) {
            const activeProject = projects[0]; // Take most recent
            if (clientPlan) clientPlan.textContent = activeProject.plan || 'Custom Plan';
            if (clientStatus) clientStatus.textContent = activeProject.status || 'Received';
            if (clientPaid) clientPaid.textContent = '₹' + (activeProject.amount || 0).toLocaleString('en-IN');

            // Render milestone tracker progress bar
            updateMilestoneProgress(activeProject.status);
        } else {
            if (clientPlan) clientPlan.textContent = 'No Active Plan';
            if (clientStatus) clientStatus.textContent = 'No Projects Found';
            if (clientPaid) clientPaid.textContent = '₹0';
            updateMilestoneProgress('None');
        }

        renderTicketsList(tickets);
    } catch (err) {
        console.error('Failed to load client modules:', err);
    }
}

// Render Owner Tables
function renderProjectsTable(projects) {
    const tbody = document.getElementById('projectsBody');
    if (!tbody) return;

    if (!projects || projects.length === 0) {
        tbody.innerHTML = '<tr class="empty-row"><td colspan="6">No projects yet. Add your first project above.</td></tr>';
        return;
    }

    tbody.innerHTML = projects.map(p => {
        const statusClass = (p.status || '').toLowerCase().replace(/\s+/g, '-');
        return `
            <tr>
                <td><strong>${escapeHtml(p.client_name)}</strong></td>
                <td>${escapeHtml(p.plan)}</td>
                <td>₹${(p.amount || 0).toLocaleString('en-IN')}</td>
                <td><span class="status-badge ${statusClass}">${escapeHtml(p.status)}</span></td>
                <td>${formatDate(p.date)}</td>
                <td>
                    <button class="delete-btn" onclick="deleteProject(${p.id})" title="Delete">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

window.deleteProject = async function(id) {
    if (!confirm('Delete this project?')) return;
    try {
        await apiCall(`/api/projects/${id}`, { method: 'DELETE' });
        initializeDashboard();
    } catch (err) {
        alert('Delete failed: ' + err.message);
    }
};

function renderInquiriesTable(inquiries) {
    const tbody = document.getElementById('inquiriesBody');
    if (!tbody) return;

    if (!inquiries || inquiries.length === 0) {
        tbody.innerHTML = '<tr class="empty-row"><td colspan="5">No inquiries logged yet.</td></tr>';
        return;
    }

    tbody.innerHTML = inquiries.map(i => `
        <tr>
            <td><strong>${escapeHtml(i.name)}</strong></td>
            <td>${escapeHtml(i.phone)}</td>
            <td>${escapeHtml(i.notes || '—')}</td>
            <td>${formatDate(i.date)}</td>
            <td>
                <button class="delete-btn" onclick="deleteInquiry(${i.id})" title="Delete">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
            </td>
        </tr>
    `).join('');
}

window.deleteInquiry = async function(id) {
    if (!confirm('Delete this inquiry?')) return;
    try {
        await apiCall(`/api/inquiries/${id}`, { method: 'DELETE' });
        initializeDashboard();
    } catch (err) {
        alert('Delete failed: ' + err.message);
    }
};

function renderActivityList(activity) {
    const list = document.getElementById('activityList');
    if (!list) return;

    if (!activity || activity.length === 0) {
        list.innerHTML = `
            <div class="activity-empty">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/></svg>
                <p>No activity logged yet.</p>
            </div>
        `;
        return;
    }

    list.innerHTML = activity.map(a => `
        <div class="activity-item">
            <span class="activity-dot ${escapeHtml(a.color)}"></span>
            <span>${escapeHtml(a.text)}</span>
            <span class="activity-time">${formatDate(a.date)} ${formatTime(a.date)}</span>
        </div>
    `).join('');
}

// Render support tickets list (for clients in Client Support Hub)
function renderTicketsList(tickets) {
    // Check if customer support tickets log exists in DOM. Let's add a log panel to client-support tab if not exists!
    let container = document.getElementById('clientTicketsContainer');
    if (!container) {
        // Find ticket form parent and insert the client ticket list there
        const form = document.getElementById('supportTicketForm');
        if (form) {
            const ticketSec = form.closest('.dashboard-section');
            if (ticketSec) {
                const listDiv = document.createElement('div');
                listDiv.className = 'dashboard-section';
                listDiv.style.marginTop = '40px';
                listDiv.innerHTML = `
                    <h2>Logged Support Tickets</h2>
                    <div class="table-wrapper">
                        <table class="dash-table">
                            <thead>
                                <tr>
                                    <th>Subject / Request</th>
                                    <th>Date</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody id="clientTicketsBody">
                                <tr class="empty-row"><td colspan="3">No support tickets logged.</td></tr>
                            </tbody>
                        </table>
                    </div>
                `;
                ticketSec.parentNode.insertBefore(listDiv, ticketSec.nextSibling);
                container = listDiv;
            }
        }
    }

    const tbody = document.getElementById('clientTicketsBody');
    if (!tbody) return;

    if (!tickets || tickets.length === 0) {
        tbody.innerHTML = '<tr class="empty-row"><td colspan="3">No support tickets logged.</td></tr>';
        return;
    }

    tbody.innerHTML = tickets.map(t => {
        let statusBadge = 'status-badge info';
        if (t.status === 'Completed') statusBadge = 'status-badge success';
        if (t.status === 'In Progress') statusBadge = 'status-badge warning';
        return `
            <tr>
                <td><strong>${escapeHtml(t.notes)}</strong></td>
                <td>${formatDate(t.date)}</td>
                <td><span class="${statusBadge}">${escapeHtml(t.status)}</span></td>
            </tr>
        `;
    }).join('');
}

// Update the CSS project milestone bar and status steps
function updateMilestoneProgress(status) {
    const progressBar = document.getElementById('milestonesProgress');
    const stepDesign = document.getElementById('step-design');
    const stepDev = document.getElementById('step-dev');
    const stepReview = document.getElementById('step-review');
    const stepLaunch = document.getElementById('step-launch');

    if (!progressBar) return;

    // Reset styles
    progressBar.style.width = '0%';
    [stepDesign, stepDev, stepReview, stepLaunch].forEach(s => {
        if (s) s.classList.remove('active', 'completed');
    });

    const val = (status || '').trim().toLowerCase();

    if (val === 'ui design' || val === 'design' || val === 'designing') {
        progressBar.style.width = '12.5%';
        if (stepDesign) stepDesign.classList.add('active');
    } else if (val === 'development' || val === 'dev' || val === 'in progress') {
        progressBar.style.width = '37.5%';
        if (stepDesign) stepDesign.classList.add('completed');
        if (stepDev) stepDev.classList.add('active');
    } else if (val === 'feedback' || val === 'review' || val === 'testing') {
        progressBar.style.width = '62.5%';
        if (stepDesign) stepDesign.classList.add('completed');
        if (stepDev) stepDev.classList.add('completed');
        if (stepReview) stepReview.classList.add('active');
    } else if (val === 'completed' || val === 'launched' || val === 'launch') {
        progressBar.style.width = '100%';
        [stepDesign, stepDev, stepReview, stepLaunch].forEach(s => {
            if (s) s.classList.add('completed');
        });
    } else {
        // Initial / Received state
        progressBar.style.width = '0%';
    }
}
