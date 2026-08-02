<?php
/**
 * Template Name: Service — AI Development
 *
 * @package SysEze
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

get_header();
$arrow = syseze_arrow();
?>

<section class="page-hero">
	<?php syseze_orbs(); ?>
	<div class="container" style="position:relative;z-index:2;">
		<div class="breadcrumbs reveal"><a href="<?php echo esc_url( home_url( '/' ) ); ?>">Home</a><span class="sep">/</span><a href="<?php echo esc_url( syseze_page_url( 'services' ) ); ?>">Services</a><span class="sep">/</span>AI Development</div>
		<span class="eyebrow reveal">AI DEVELOPMENT</span>
		<h1 class="reveal delay-1">Web &amp; app development.<br/><span class="gradient-text">Built and run by AI.</span></h1>
		<p class="lead reveal delay-2">From first line of code to daily operations — we design, build, and manage your websites and applications using AI-driven development, so you launch faster and never fall behind.</p>
		<div class="hero-ctas reveal delay-3" style="justify-content:center;">
			<a href="<?php echo esc_url( syseze_page_url( 'contact' ) ); ?>" class="btn btn-primary">Talk to an AI Dev Expert <?php echo $arrow; ?></a>
		</div>
	</div>
</section>

<section class="stats-section">
	<div class="container">
		<div class="stats stats-3">
			<div class="stat reveal"><div class="stat-num">2-4 wks</div><div class="stat-label">Idea to launch</div></div>
			<div class="stat reveal delay-1"><div class="stat-num">60%</div><div class="stat-label">Faster delivery</div></div>
			<div class="stat reveal delay-2"><div class="stat-num">24/7</div><div class="stat-label">Ongoing AI-assisted management</div></div>
		</div>
	</div>
</section>

<section class="section">
	<div class="container">
		<div class="section-head reveal">
			<span class="eyebrow">What you get</span>
			<h2>Capabilities, end to end</h2>
			<p>Build, launch, and run — all from one accountable team.</p>
		</div>
		<div class="cap-grid">
			<div class="cap reveal">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg></div>
				<h3>AI-Assisted Web Development</h3>
				<p>Custom websites and web apps built faster with AI-powered coding, from design to deployment.</p>
			</div>
			<div class="cap reveal delay-1">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg></div>
				<h3>Mobile &amp; Cross-Platform Apps</h3>
				<p>Native and cross-platform apps built and iterated rapidly with AI-assisted engineering.</p>
			</div>
			<div class="cap reveal delay-2">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></div>
				<h3>Full-Stack Build &amp; Launch</h3>
				<p>Frontend, backend, database, and hosting — one team owns the entire build, start to finish.</p>
			</div>
			<div class="cap reveal">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg></div>
				<h3>AI Agents &amp; Automation</h3>
				<p>Chatbots, workflow automation, and AI agents embedded directly into your product.</p>
			</div>
			<div class="cap reveal delay-1">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3.4-7.02"/><polyline points="21 3 21 9 15 9"/></svg></div>
				<h3>Ongoing Management &amp; Updates</h3>
				<p>We don't just build it and leave — continuous updates, monitoring, and feature iteration.</p>
			</div>
			<div class="cap reveal delay-2">
				<div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></div>
				<h3>Rapid Prototyping</h3>
				<p>Go from idea to working prototype in days, not months, using AI-accelerated development.</p>
			</div>
		</div>
	</div>
</section>

<section class="section" style="background:linear-gradient(180deg, transparent, rgba(17,24,39,0.4) 50%, transparent);">
	<div class="container">
		<div class="section-head reveal">
			<span class="eyebrow">Our approach</span>
			<h2>A clear, 4-step path</h2>
		</div>
		<div class="timeline">
			<div class="step reveal"><div class="ring">01</div><h3>Define</h3><p>We scope the product, choose the stack, and define what "done" looks like for v1.</p></div>
			<div class="step reveal delay-1"><div class="ring">02</div><h3>Prototype</h3><p>AI-accelerated prototyping gets a working version in front of you fast.</p></div>
			<div class="step reveal delay-2"><div class="ring">03</div><h3>Build &amp; Launch</h3><p>Full-stack development, testing, and deployment — done right, not just done fast.</p></div>
			<div class="step reveal delay-3"><div class="ring">04</div><h3>Manage &amp; Iterate</h3><p>We stay on as your dev team — fixing, updating, and shipping new features.</p></div>
		</div>
	</div>
</section>

<section class="section">
	<div class="container">
		<div class="section-head reveal">
			<span class="eyebrow">Tools of the trade</span>
			<h2>Technologies &amp; platforms</h2>
		</div>
		<div class="tech-strip reveal delay-1">
			<span class="tech-chip"><span class="dot"></span>React</span>
			<span class="tech-chip"><span class="dot"></span>Next.js</span>
			<span class="tech-chip"><span class="dot"></span>Node.js</span>
			<span class="tech-chip"><span class="dot"></span>Python</span>
			<span class="tech-chip"><span class="dot"></span>Claude &amp; GPT APIs</span>
			<span class="tech-chip"><span class="dot"></span>Flutter</span>
			<span class="tech-chip"><span class="dot"></span>Firebase</span>
			<span class="tech-chip"><span class="dot"></span>Supabase</span>
		</div>
	</div>
</section>

<section class="section">
	<div class="container">
		<div class="callout reveal">
			<p><strong>AI speeds up how fast we build — it doesn't replace the judgment behind good architecture, security, and UX.</strong> Every AI-generated line is reviewed, tested, and owned by our engineers before it ships. You get the speed of AI with the accountability of a real dev team.</p>
		</div>
	</div>
</section>

<section class="section" style="background:linear-gradient(180deg, transparent, rgba(17,24,39,0.4) 50%, transparent);">
	<div class="container">
		<div class="section-head reveal">
			<span class="eyebrow">FAQ</span>
			<h2>Questions we hear a lot</h2>
		</div>
		<div class="faq">
			<div class="faq-item reveal">
				<button class="faq-q" aria-expanded="false"><span>Does using AI mean lower quality code?</span><span class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="5 12 19 12"/></svg></span></button>
				<div class="faq-a"><p>No. AI accelerates the first draft; our engineers review, test, and refine everything before it ships. You get senior-level oversight at a fraction of the traditional build time.</p></div>
			</div>
			<div class="faq-item reveal">
				<button class="faq-q" aria-expanded="false"><span>Who owns the code and the product?</span><span class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="5 12 19 12"/></svg></span></button>
				<div class="faq-a"><p>You do, fully. Source code, repositories, and infrastructure are yours from day one — no vendor lock-in.</p></div>
			</div>
			<div class="faq-item reveal">
				<button class="faq-q" aria-expanded="false"><span>Can you build both websites and mobile apps?</span><span class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="5 12 19 12"/></svg></span></button>
				<div class="faq-a"><p>Yes. We build responsive web apps, e-commerce sites, internal tools, and native/cross-platform mobile apps from the same team.</p></div>
			</div>
			<div class="faq-item reveal">
				<button class="faq-q" aria-expanded="false"><span>Will you manage the app after it launches?</span><span class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="5 12 19 12"/></svg></span></button>
				<div class="faq-a"><p>Yes — that's part of the service. Ongoing updates, bug fixes, monitoring, and new features are handled continuously, not as a one-time handoff.</p></div>
			</div>
			<div class="faq-item reveal">
				<button class="faq-q" aria-expanded="false"><span>We already have a website or app — can you improve it with AI tooling?</span><span class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="5 12 19 12"/></svg></span></button>
				<div class="faq-a"><p>Absolutely. We audit your existing codebase and bring AI-assisted development into your update and feature cycle without a full rebuild.</p></div>
			</div>
		</div>
	</div>
</section>

<section class="section">
	<div class="container">
		<div class="section-head reveal">
			<span class="eyebrow">Explore more</span>
			<h2>Related services</h2>
		</div>
		<div class="related-services">
			<a class="related-card reveal" href="<?php echo esc_url( syseze_page_url( 'it-consulting' ) ); ?>">
				<div class="rc-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg></div>
				<h4>IT Consulting</h4>
				<p>Strategic roadmaps that align your product build with business goals.</p>
				<span class="rc-arrow">Learn more →</span>
			</a>
			<a class="related-card reveal delay-1" href="<?php echo esc_url( syseze_page_url( 'cloud-services' ) ); ?>">
				<div class="rc-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg></div>
				<h4>Cloud Services</h4>
				<p>The hosting and infrastructure your app runs on, sized and secured correctly.</p>
				<span class="rc-arrow">Learn more →</span>
			</a>
			<a class="related-card reveal delay-2" href="<?php echo esc_url( syseze_page_url( 'business-support' ) ); ?>">
				<div class="rc-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></div>
				<h4>Business Support</h4>
				<p>Ongoing, pay-as-you-go IT support once your product is live.</p>
				<span class="rc-arrow">Learn more →</span>
			</a>
		</div>
	</div>
</section>

<?php syseze_cta_banner( 'Have an idea for a website or app?', "Get a free scope call — we'll tell you what's realistic to build, how fast, and what it'll cost.", 'Contact Us' ); ?>

<?php get_footer(); ?>
