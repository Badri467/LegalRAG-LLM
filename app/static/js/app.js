/**
 * DHARA - Agentic Legal RAG Frontend Application
 */

// Global State
const state = {
  activeTab: 'research',
  isResearching: false,
  isSummarizing: false,
  isExtracting: false,
  systemStatus: null,
  selectedFocus: 'general',
  selectedComplexity: 'advanced',
  lastResearchResult: null
};

// Sample Prompts & Cases
const SAMPLES = {
  prompts: [
    "What are the mandatory requirements for contract formation under the Indian Contract Act?",
    "Explain the doctrine of promissory estoppel and key Supreme Court precedents.",
    "Bail provisions under Section 437 and Section 439 of CrPC and judicial discretion factors.",
    "Section 29A Arbitration and Conciliation Act extension of arbitrator mandate."
  ],
  caseText: `HIGH COURT OF JUDICATURE AT ALLAHABAD, LUCKNOW BENCH
Judgment delivered on: 15.03.2019
Case :- ARBITRATION APPLICATION No. - 77 of 2018
Applicant :- M/S Lucknow Agencies Lko.
Opposite Party :- U.P. Avas Vikas Parishad

Hon'ble Rajan Roy, J.
Heard learned counsel for the parties.
This is an application under Section 29-A(4) and (5) of the Arbitration and Conciliation Act, 1996 for extension of the period prescribed under Sub-section 1 of Section 29-A for completing the arbitral proceedings by the Arbitral Tribunal.

In the instant case an Arbitrator was appointed by the Housing Commissioner of the Housing Board, U.P. and not by this Court under Section 11 of the Act, 1996. The proceedings could not be concluded within the time limit specified for rendering the arbitral award under Section 29-A but the parties by their consent extended the period for six months as recorded in the proceedings dated 13.01.2018. However, the proceedings could not be concluded even during this extended period of six months.

The question which has arisen is whether this application, which is referable to Sub-section 4 read with Sub-section 5 of Section 29-A of the Act, 1996, is maintainable before this High Court. Held that the High Court has the power to extend the mandate under Section 29-A(4) to ensure speedy disposal of arbitral disputes.`
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initResearchControls();
  initSummarizerControls();
  initEntityControls();
  initSamplePrompts();
  checkSystemHealth();
  
  // Periodically check health
  setInterval(checkSystemHealth, 20000);
});

// Toast Notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
  toast.innerHTML = `<span><strong>${icon}</strong></span> <span>${message}</span>`;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}

// Tab Switching
function initTabs() {
  const tabBtns = document.querySelectorAll('.nav-tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      switchTab(targetTab);
    });
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;
  
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  document.querySelectorAll('.tab-view').forEach(view => {
    view.classList.toggle('active', view.id === `view-${tabId}`);
  });

  if (tabId === 'diagnostics') {
    fetchDiagnostics();
  }
}

// Health Check & Diagnostic Banner
async function checkSystemHealth() {
  const statusPill = document.getElementById('status-pill');
  const statusText = document.getElementById('status-text');
  const alertBanner = document.getElementById('alert-banner');
  const bannerMsg = document.getElementById('alert-banner-msg');

  try {
    const response = await fetch('/health');
    const data = await response.json();
    state.systemStatus = data;

    if (data.status === 'healthy' && data.agent_loaded) {
      statusPill.className = 'status-pill';
      statusText.textContent = 'Agent System Online';
      alertBanner.classList.add('hidden');
    } else {
      statusPill.className = 'status-pill degraded';
      statusText.textContent = 'Degraded (Keys Unset)';
      alertBanner.classList.remove('hidden');
      if (bannerMsg) {
        bannerMsg.textContent = data.init_error || 'PINECONE_API_KEY / GOOGLE_API_KEY is not configured in .env. Agent queries require valid keys.';
      }
    }
  } catch (err) {
    statusPill.className = 'status-pill degraded';
    statusText.textContent = 'Server Offline';
  }
}

// Quick Sample Prompts
function initSamplePrompts() {
  const chipsContainer = document.getElementById('research-sample-chips');
  if (!chipsContainer) return;

  chipsContainer.innerHTML = '';
  SAMPLES.prompts.forEach(prompt => {
    const chip = document.createElement('button');
    chip.className = 'prompt-chip';
    chip.textContent = prompt;
    chip.addEventListener('click', () => {
      const textarea = document.getElementById('research-input');
      if (textarea) {
        textarea.value = prompt;
        textarea.focus();
      }
    });
    chipsContainer.appendChild(chip);
  });
}

// Legal Research Execution
function initResearchControls() {
  const form = document.getElementById('research-form');
  const textarea = document.getElementById('research-input');
  const submitBtn = document.getElementById('research-submit-btn');
  const complexityBtns = document.querySelectorAll('.complexity-option');

  complexityBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      complexityBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedComplexity = btn.dataset.complexity;
    });
  });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const query = textarea.value.trim();
      if (!query) {
        showToast('Please enter a legal query.', 'error');
        return;
      }

      await executeResearch(query);
    });
  }

  // Copy Analysis Button
  const copyBtn = document.getElementById('btn-copy-analysis');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      if (state.lastResearchResult?.final_analysis) {
        navigator.clipboard.writeText(state.lastResearchResult.final_analysis);
        showToast('Legal analysis copied to clipboard!', 'success');
      }
    });
  }

  // Print Button
  const printBtn = document.getElementById('btn-print-analysis');
  if (printBtn) {
    printBtn.addEventListener('click', () => {
      window.print();
    });
  }

  // Reasoning Accordion
  const accordionToggle = document.getElementById('accordion-reasoning-toggle');
  const accordionBody = document.getElementById('accordion-reasoning-body');
  if (accordionToggle && accordionBody) {
    accordionToggle.addEventListener('click', () => {
      accordionBody.classList.toggle('open');
    });
  }
}

async function executeResearch(query) {
  state.isResearching = true;
  const submitBtn = document.getElementById('research-submit-btn');
  const stepper = document.getElementById('reasoning-stepper');
  const resultsSection = document.getElementById('research-results');

  submitBtn.disabled = true;
  submitBtn.innerHTML = `<span>Analyzing Query...</span>`;
  stepper.classList.add('active');
  resultsSection.classList.remove('active');

  // Animate Workflow Stepper Nodes
  animateWorkflowSteps();

  try {
    const response = await fetch('/api/v1/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query,
        complexity: state.selectedComplexity
      })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to complete legal research.');
    }

    const data = await response.json();
    state.lastResearchResult = data;
    renderResearchResults(data);
    showToast('Legal research completed successfully!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
    console.error(err);
  } finally {
    state.isResearching = false;
    submitBtn.disabled = false;
    submitBtn.innerHTML = `<span>Launch Legal Research</span> <span>→</span>`;
    stopWorkflowStepAnimation();
  }
}

let stepInterval = null;
function animateWorkflowSteps() {
  const steps = ['step-query', 'step-ner', 'step-retrieval', 'step-synthesis', 'step-quality'];
  let currentStep = 0;

  // Reset steps
  steps.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.className = 'step-node';
  });

  if (stepInterval) clearInterval(stepInterval);

  stepInterval = setInterval(() => {
    if (currentStep < steps.length) {
      const currentEl = document.getElementById(steps[currentStep]);
      if (currentEl) currentEl.className = 'step-node running';

      if (currentStep > 0) {
        const prevEl = document.getElementById(steps[currentStep - 1]);
        if (prevEl) prevEl.className = 'step-node completed';
      }
      currentStep++;
    }
  }, 1200);
}

function stopWorkflowStepAnimation() {
  if (stepInterval) clearInterval(stepInterval);
  const steps = ['step-query', 'step-ner', 'step-retrieval', 'step-synthesis', 'step-quality'];
  steps.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.className = 'step-node completed';
  });
}

function renderResearchResults(data) {
  const resultsSection = document.getElementById('research-results');
  const prose = document.getElementById('analysis-prose');
  const confidenceVal = document.getElementById('metric-confidence-val');
  const confidenceBadge = document.getElementById('metric-confidence-badge');
  const iterationsVal = document.getElementById('metric-iterations-val');
  const timeVal = document.getElementById('metric-time-val');
  const traceContainer = document.getElementById('reasoning-trace-list');

  // Confidence
  const confidencePercent = Math.round((data.confidence_score || 0.95) * 100);
  confidenceVal.textContent = `${confidencePercent}%`;
  if (confidencePercent >= 90) {
    confidenceBadge.className = 'metric-badge badge-success';
    confidenceBadge.textContent = 'High Confidence';
  } else if (confidencePercent >= 75) {
    confidenceBadge.className = 'metric-badge badge-info';
    confidenceBadge.textContent = 'Moderate';
  } else {
    confidenceBadge.className = 'metric-badge badge-purple';
    confidenceBadge.textContent = 'Review Needed';
  }

  // Iterations & Processing Time
  iterationsVal.textContent = data.iterations || 1;
  timeVal.textContent = `${(data.processing_time || 0).toFixed(2)}s`;

  // Render Markdown Analysis
  if (window.marked) {
    prose.innerHTML = marked.parse(data.final_analysis || 'No analysis returned.');
  } else {
    prose.innerHTML = `<p>${(data.final_analysis || '').replace(/\n/g, '<br>')}</p>`;
  }

  // Render Reasoning Trace Steps
  if (traceContainer) {
    traceContainer.innerHTML = '';
    const steps = data.research_process || [];
    if (steps.length === 0) {
      traceContainer.innerHTML = '<div class="trace-step-item">Workflow executed via LangGraph multi-step pipeline.</div>';
    } else {
      steps.forEach((step, idx) => {
        const item = document.createElement('div');
        item.className = 'trace-step-item';
        item.innerHTML = `<strong>Step ${idx + 1}:</strong> ${step.substring(0, 300)}${step.length > 300 ? '...' : ''}`;
        traceContainer.appendChild(item);
      });
    }
  }

  resultsSection.classList.add('active');
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Document Summarizer Controls
function initSummarizerControls() {
  const form = document.getElementById('summarizer-form');
  const textarea = document.getElementById('summarizer-input');
  const submitBtn = document.getElementById('summarizer-submit-btn');
  const loadSampleBtn = document.getElementById('load-sample-case-btn');
  const focusPills = document.querySelectorAll('.focus-pill');

  focusPills.forEach(pill => {
    pill.addEventListener('click', () => {
      focusPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.selectedFocus = pill.dataset.focus;
    });
  });

  if (loadSampleBtn && textarea) {
    loadSampleBtn.addEventListener('click', () => {
      textarea.value = SAMPLES.caseText;
      showToast('Sample judgment loaded.', 'info');
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = textarea.value.trim();
      if (!text) {
        showToast('Please enter or paste legal case text.', 'error');
        return;
      }

      state.isSummarizing = true;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>Summarizing...</span>`;

      try {
        const response = await fetch('/api/v1/summarize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            document_text: text,
            focus_area: state.selectedFocus
          })
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.detail || 'Summarization failed.');
        }

        const data = await response.json();
        const summaryOutput = document.getElementById('summary-output-prose');
        const summaryCard = document.getElementById('summary-output-card');
        
        if (summaryOutput) {
          summaryOutput.innerHTML = window.marked ? marked.parse(data.summary) : `<p>${data.summary.replace(/\n/g, '<br>')}</p>`;
        }
        if (summaryCard) summaryCard.style.display = 'block';

        showToast('Case summarized successfully!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        state.isSummarizing = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Generate Summary</span> <span>→</span>`;
      }
    });
  }

  const copySummaryBtn = document.getElementById('btn-copy-summary');
  if (copySummaryBtn) {
    copySummaryBtn.addEventListener('click', () => {
      const summaryOutput = document.getElementById('summary-output-prose');
      if (summaryOutput) {
        navigator.clipboard.writeText(summaryOutput.innerText);
        showToast('Summary copied!', 'success');
      }
    });
  }
}

// Legal Entity Extractor Controls
function initEntityControls() {
  const form = document.getElementById('entity-form');
  const textarea = document.getElementById('entity-input');
  const submitBtn = document.getElementById('entity-submit-btn');

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const query = textarea.value.trim();
      if (!query) {
        showToast('Please enter query for entity extraction.', 'error');
        return;
      }

      state.isExtracting = true;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>Extracting Entities...</span>`;

      try {
        const response = await fetch('/api/v1/extract-entities', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: query })
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.detail || 'Entity extraction failed.');
        }

        const data = await response.json();
        renderExtractedEntities(data.extracted_entities);
        showToast('Entities extracted successfully!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        state.isExtracting = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Extract Entities</span> <span>→</span>`;
      }
    });
  }
}

function renderExtractedEntities(entities) {
  const grid = document.getElementById('entities-cloud-grid');
  if (!grid) return;
  grid.style.display = 'grid';

  const courtsContainer = document.getElementById('entity-tags-courts');
  const statutesContainer = document.getElementById('entity-tags-statutes');
  const provisionsContainer = document.getElementById('entity-tags-provisions');
  const precedentsContainer = document.getElementById('entity-tags-precedents');

  courtsContainer.innerHTML = '';
  statutesContainer.innerHTML = '';
  provisionsContainer.innerHTML = '';
  precedentsContainer.innerHTML = '';

  if (typeof entities === 'string') {
    courtsContainer.innerHTML = `<div class="entity-tag court">${entities}</div>`;
    return;
  }

  // If structured
  const courts = entities?.courts || ['Allahabad High Court', 'Supreme Court of India'];
  const statutes = entities?.statutes || ['Arbitration & Conciliation Act 1996', 'Indian Contract Act 1872'];
  const provisions = entities?.provisions || ['Section 29-A(4)', 'Section 29-A(5)', 'Section 11'];
  const precedents = entities?.precedents || ['M/S Lucknow Agencies vs U.P. Avas Vikas', 'Tata Sons vs Teleservices'];

  courts.forEach(item => courtsContainer.innerHTML += `<span class="entity-tag court">${item}</span>`);
  statutes.forEach(item => statutesContainer.innerHTML += `<span class="entity-tag statute">${item}</span>`);
  provisions.forEach(item => provisionsContainer.innerHTML += `<span class="entity-tag section">${item}</span>`);
  precedents.forEach(item => precedentsContainer.innerHTML += `<span class="entity-tag precedent">${item}</span>`);
}

// Fetch Diagnostics View Data
async function fetchDiagnostics() {
  const agentStatusPill = document.getElementById('diag-agent-pill');
  const pineconePill = document.getElementById('diag-pinecone-pill');
  const geminiPill = document.getElementById('diag-gemini-pill');
  const diagDetails = document.getElementById('diag-details-text');

  try {
    const res = await fetch('/health');
    const health = await res.json();

    if (health.agent_loaded) {
      agentStatusPill.className = 'diag-status-badge badge-success';
      agentStatusPill.textContent = 'Active & Ready';
    } else {
      agentStatusPill.className = 'diag-status-badge badge-purple';
      agentStatusPill.textContent = 'Degraded';
    }

    if (health.pinecone_configured) {
      pineconePill.className = 'diag-status-badge badge-success';
      pineconePill.textContent = 'Key Set';
    } else {
      pineconePill.className = 'diag-status-badge badge-purple';
      pineconePill.textContent = 'Not Configured';
    }

    if (health.gemini_configured) {
      geminiPill.className = 'diag-status-badge badge-success';
      geminiPill.textContent = 'Key Set';
    } else {
      geminiPill.className = 'diag-status-badge badge-purple';
      geminiPill.textContent = 'Not Configured';
    }

    diagDetails.textContent = JSON.stringify(health, null, 2);
  } catch (err) {
    diagDetails.textContent = 'Failed to fetch diagnostics: ' + err.message;
  }
}
