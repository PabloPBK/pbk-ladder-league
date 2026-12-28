-- Inherit the project's global upload limit for private training videos.
update storage.buckets set file_size_limit = null
where id = 'staff-training' and public = false;
