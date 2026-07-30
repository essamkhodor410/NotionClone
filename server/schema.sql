-- ---------------------------------------------------------------
-- Notion-style collaborative workspace — MySQL schema
-- Run once:  mysql -u root -p < schema.sql
-- ---------------------------------------------------------------

CREATE DATABASE IF NOT EXISTS notionclone
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE notionclone;

-- Order matters: drop children before parents.
DROP TABLE IF EXISTS blocks;
DROP TABLE IF EXISTS pages;
DROP TABLE IF EXISTS project_members;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS users;

-- ---------------------------------------------------------------
-- users
-- `username` is the invite handle, so it carries a UNIQUE index.
-- utf8mb4_unicode_ci is case-insensitive, which means "Sarah" and
-- "sarah" collide on insert — exactly what we want for handles.
-- ---------------------------------------------------------------
CREATE TABLE users (
  id            CHAR(36)     NOT NULL PRIMARY KEY,
  username      VARCHAR(32)  NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name  VARCHAR(64)  NOT NULL,
  avatar_color  VARCHAR(7)   NOT NULL DEFAULT '#6b7280',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------
CREATE TABLE projects (
  id         CHAR(36)     NOT NULL PRIMARY KEY,
  name       VARCHAR(120) NOT NULL,
  icon       VARCHAR(32)  NOT NULL DEFAULT 'book',
  owner_id   CHAR(36)     NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_owner
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  KEY idx_projects_owner (owner_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- project_members  — the entire access-control model
--
-- A user sees a project if and only if a row exists here. There is
-- no "public" flag and no global admin bypass; every read and write
-- path joins against this table. The composite UNIQUE key makes
-- double-inviting someone a database error rather than a duplicate row.
-- ---------------------------------------------------------------
CREATE TABLE project_members (
  id         CHAR(36)  NOT NULL PRIMARY KEY,
  project_id CHAR(36)  NOT NULL,
  user_id    CHAR(36)  NOT NULL,
  role       ENUM('owner','editor','viewer') NOT NULL DEFAULT 'editor',
  invited_by CHAR(36)  NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_members_project
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_members_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_members_inviter
    FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_member (project_id, user_id),
  KEY idx_members_user (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- pages  — a page belongs to exactly one project, so project
-- membership transitively governs page access.
-- ---------------------------------------------------------------
CREATE TABLE pages (
  id         CHAR(36)     NOT NULL PRIMARY KEY,
  project_id CHAR(36)     NOT NULL,
  title      VARCHAR(255) NOT NULL DEFAULT 'Untitled',
  icon       VARCHAR(32)  NOT NULL DEFAULT 'file',
  position   DOUBLE       NOT NULL DEFAULT 1000,
  created_by CHAR(36)     NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                          ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pages_project
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_pages_creator
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  KEY idx_pages_project (project_id, position)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- blocks
--
-- `position` is a DOUBLE rather than an INT on purpose. Inserting
-- between two blocks takes the midpoint of their positions, so a
-- new block never requires rewriting the positions of its siblings.
-- That matters here: renumbering rows while three people are typing
-- is how you get flicker and lost edits.
-- ---------------------------------------------------------------
CREATE TABLE blocks (
  id         CHAR(36) NOT NULL PRIMARY KEY,
  page_id    CHAR(36) NOT NULL,
  type       ENUM('paragraph','heading1','heading2','heading3',
                  'bulleted','numbered','todo','quote','code','divider')
             NOT NULL DEFAULT 'paragraph',
  content    TEXT     NULL,
  checked    BOOLEAN  NOT NULL DEFAULT FALSE,
  position   DOUBLE   NOT NULL,
  updated_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                       ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_blocks_page
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE,
  CONSTRAINT fk_blocks_editor
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
  KEY idx_blocks_page (page_id, position)
) ENGINE=InnoDB;
