 -- SecureVote Database Schema (Phase 2)

-- Database setup
CREATE DATABASE IF NOT EXISTS `securevote` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `securevote`;
SET FOREIGN_KEY_CHECKS = 0;

-- Platform announcements and their author
CREATE TABLE IF NOT EXISTS `announcements` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('draft','published') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
  `icon` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_announcements_author` (`created_by`),
  CONSTRAINT `fk_announcements_author` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Administrative and security audit trail
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `actor_user_id` int unsigned DEFAULT NULL,
  `action` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `details` text COLLATE utf8mb4_unicode_ci,
  `category` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_logs_created_at` (`created_at`),
  KEY `fk_audit_logs_actor` (`actor_user_id`),
  CONSTRAINT `fk_audit_logs_actor` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Candidate applications submitted for election positions
CREATE TABLE IF NOT EXISTS `candidate_applications` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `applicant_user_id` int unsigned NOT NULL,
  `position_id` int unsigned NOT NULL,
  `study_year` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gpa` decimal(4,2) DEFAULT NULL,
  `manifesto` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `priorities` text COLLATE utf8mb4_unicode_ci,
  `photo_path` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('pending','approved','rejected') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `submitted_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reviewed_by` int unsigned DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_applications_user_position` (`applicant_user_id`,`position_id`),
  KEY `fk_applications_position` (`position_id`),
  KEY `fk_applications_reviewer` (`reviewed_by`),
  CONSTRAINT `fk_applications_position` FOREIGN KEY (`position_id`) REFERENCES `positions` (`id`),
  CONSTRAINT `fk_applications_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_applications_user` FOREIGN KEY (`applicant_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Approved candidates available to receive votes
CREATE TABLE IF NOT EXISTS `candidates` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `position_id` int unsigned NOT NULL,
  `application_id` int unsigned DEFAULT NULL,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `department` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `study_year` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gpa` decimal(4,2) DEFAULT NULL,
  `color` char(7) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `manifesto` text COLLATE utf8mb4_unicode_ci,
  `priorities` text COLLATE utf8mb4_unicode_ci,
  `photo_path` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_candidates_application` (`application_id`),
  KEY `idx_candidates_position` (`position_id`),
  CONSTRAINT `fk_candidates_application` FOREIGN KEY (`application_id`) REFERENCES `candidate_applications` (`id`),
  CONSTRAINT `fk_candidates_position` FOREIGN KEY (`position_id`) REFERENCES `positions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Departments eligible for a specific election
CREATE TABLE IF NOT EXISTS `election_departments` (
  `election_id` int unsigned NOT NULL,
  `department_name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`election_id`,`department_name`),
  CONSTRAINT `fk_election_departments_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Elections and their status and result settings
CREATE TABLE IF NOT EXISTS `elections` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `election_type` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('upcoming','open','closed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'upcoming',
  `starts_at` datetime DEFAULT NULL,
  `closes_at` datetime DEFAULT NULL,
  `eligible_voters` int unsigned NOT NULL DEFAULT '0',
  `is_campus_wide` tinyint(1) NOT NULL DEFAULT '1',
  `results_visibility` enum('live','after') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'after',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Positions or offices included in an election
CREATE TABLE IF NOT EXISTS `positions` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `election_id` int unsigned NOT NULL,
  `title` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `max_choices` smallint unsigned NOT NULL DEFAULT '1',
  `display_order` smallint unsigned NOT NULL DEFAULT '1',
  `accepting_applications` tinyint(1) NOT NULL DEFAULT '0',
  `application_requirements` text COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_positions_election` (`election_id`),
  CONSTRAINT `fk_positions_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Anonymous receipt codes issued after voting
CREATE TABLE IF NOT EXISTS `receipts` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `election_id` int unsigned NOT NULL,
  `receipt_code` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recorded_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_receipts_code` (`receipt_code`),
  KEY `fk_receipts_election` (`election_id`),
  CONSTRAINT `fk_receipts_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Voters and administrators registered in the system
CREATE TABLE IF NOT EXISTS `users` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `full_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `student_id` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `department` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(254) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('voter','admin') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'voter',
  `status` enum('pending','approved','rejected') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_student_id` (`student_id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tracks whether a user has participated for a position
CREATE TABLE IF NOT EXISTS `voter_participation` (
  `user_id` int unsigned NOT NULL,
  `position_id` int unsigned NOT NULL,
  `cast_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`,`position_id`),
  KEY `fk_participation_position` (`position_id`),
  CONSTRAINT `fk_participation_position` FOREIGN KEY (`position_id`) REFERENCES `positions` (`id`),
  CONSTRAINT `fk_participation_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Individual vote records linked to candidates
CREATE TABLE IF NOT EXISTS `votes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `candidate_id` int unsigned NOT NULL,
  `cast_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_votes_candidate` (`candidate_id`),
  CONSTRAINT `fk_votes_candidate` FOREIGN KEY (`candidate_id`) REFERENCES `candidates` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Restore foreign-key enforcement after schema creation
SET FOREIGN_KEY_CHECKS = 1;
