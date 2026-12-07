# Usage (from a PortableMind server checkout): MIND_EXPLORER_MANIFEST=/path/to/manifest.json bundle exec rails runner validate.rb
doc = JSON.parse(File.read(File.expand_path(ENV.fetch('MIND_EXPLORER_MANIFEST', 'manifest.json'))))
errors = Service::AppManifest.new(doc).errors
puts "AppManifest.new(doc).errors => #{errors.inspect}"
Service::AppManifest.validate!(doc)
puts "AppManifest.validate! => OK (#{errors.size} errors)"
puts "tools=#{doc['tools'].size}/#{Service::AppManifest::TOOLS_MAX} views=#{doc['views'].size}/#{Service::AppManifest::VIEWS_MAX}"
