# frozen_string_literal: true

require 'rails_helper'

# Mind Explorer (the built manifest.json; set MIND_EXPLORER_MANIFEST to its path), installed through the API's review-and-confirm
# and run through the real sandbox: over the app's MCP connection (a chat tool) and PortableMind's own view doors.
RSpec.describe 'Mind Explorer app', type: :request do
  include_context 'embedded apps'

  MANIFEST_PATH = File.expand_path(ENV.fetch('MIND_EXPLORER_MANIFEST'))
  let(:manifest) { JSON.parse(File.read(MANIFEST_PATH)) }

  def rpc(method, params = {}, as: member)
    post '/api/v1/mcp/apps/mind_explorer', params: { jsonrpc: '2.0', id: 1, method:, params: }.to_json,
                                           headers: { 'Authorization' => "Bearer #{as.to_jwt}", 'Content-Type' => 'application/json' }
    json
  end

  def call(name, arguments = {}, as: member)
    result = rpc('tools/call', { name:, arguments: }, as:)['result']
    expect(result).to be_present, "no result: #{json.inspect[0, 600]}"
    expect(result['isError']).to be(false), result.dig('content', 0, 'text')
    result
  end

  def data(name, arguments = {}, as: member) = call(name, arguments, as:)['structuredContent']

  def mtype(iid) = LlmMemoryType.find_or_create_by!(internal_identifier: iid, tenant_id: nil) { |t| t.description = iid }

  def reln_type(iid) = LlmMemoryRelnType.find_or_create_by!(internal_identifier: iid, tenant_id: nil) { |t| t.description = iid }

  let!(:mind) { LlmMind.create!(tenant_id: tenant.id, name: 'product-mind', active: true) }

  def memory(title, type, importance, tags, user: member, mind_id: mind.id, **extra)
    LlmMemory.create!({ tenant_id: tenant.id, title:, llm_memory_type: mtype(type), importance_score: importance,
                        user_id: user&.id, llm_mind_id: mind_id,
                        custom_fields: { 'content' => "Body of #{title}", 'tags' => tags, 'created_via' => 'spec' } }.merge(extra))
  end

  let!(:ledger) { memory('Use Postgres for the ledger', 'decision', 0.9, %w[arch db]) }
  let!(:dark) { memory('Prefers dark mode', 'preference', 0.6, %w[ui]) }
  let!(:chain) { memory('Ledger rows are hash-chained', 'fact', 0.7, %w[db security], user: admin) }
  let!(:hive) { memory('Releases ship on Tuesdays', 'learning', 0.5, %w[process], user: nil, mind_id: nil) }
  let!(:ctx) { memory('Q1 focus is onboarding', 'context', 0.4, %w[process]) }

  before do
    allow_any_instance_of(Service::LlmMemoryService).to receive(:embeddings_enabled?).and_return(false)
    LlmMemoryReln.create!(tenant_id: tenant.id, source_memory: ledger, target_memory: chain, llm_memory_reln_type: reln_type('depends_on'), strength: 0.9)
    LlmMemoryReln.create!(tenant_id: tenant.id, source_memory: ledger, target_memory: dark, llm_memory_reln_type: reln_type('related_to'), strength: 0.4)
    LlmMemoryReln.create!(tenant_id: tenant.id, source_memory: chain, target_memory: hive, llm_memory_reln_type: reln_type('references'), strength: 0.6)
    enable!(tenant)
  end

  it 'passes the install validator with no errors' do
    expect(Service::AppManifest.new(manifest).errors).to eq([])
  end

  context 'without the memory capabilities (a basic member)' do
    before do
      install_custom!(manifest)
      expect(response).to have_http_status(:created), json.inspect[0, 800]
    end

    it 'lists none of the tools: nothing the person could not run' do
      expect(rpc('tools/list').dig('result', 'tools')).to eq([])
    end
  end

  context 'with the memory capabilities' do
    include_context 'permissive security'

    before do
      allow(Service::Security).to receive(:has_class_level_capability?).and_return(true)
      post '/api/v1/apps/install', params: { manifest:, dry_run: true }, headers: jwt_headers(admin, tenant), as: :json
      @review = json
      post '/api/v1/apps/install', params: { manifest:, confirm_grants: @review['grant_digest'] },
                                   headers: jwt_headers(admin, tenant), as: :json
      expect(response).to have_http_status(:created), json.inspect[0, 800]
    end

    it 'reviews the six tools with their visibility, and asks first for the writers' do
      tools = @review.dig('review', 'tools') || @review.dig('review', 'app', 'tools')
      File.write(ENV['REVIEW_OUT'], JSON.pretty_generate(@review['review'])) if ENV['REVIEW_OUT']
      expect(tools.pluck('name')).to contain_exactly(*%w[mind_explorer_overview mind_explorer_search mind_explorer_detail
                                                        mind_explorer_boost mind_explorer_remember mind_explorer_archive])
      listed = rpc('tools/list').dig('result', 'tools').to_h { |t| [t['name'], t.dig('_meta', 'ui', 'visibility')] }
      expect(listed).to eq('mind_explorer_overview' => %w[model app], 'mind_explorer_search' => %w[model app],
                           'mind_explorer_detail' => %w[model app], 'mind_explorer_boost' => %w[app],
                           'mind_explorer_remember' => %w[app], 'mind_explorer_archive' => %w[app])
      view = rpc('resources/list').dig('result', 'resources').sole
      html = rpc('resources/read', { uri: view['uri'] }).dig('result', 'contents', 0, 'text')
      expect(html).to include('ui/initialize', 'ui/notifications/size-changed', 'ui/open-link', 'ui/message')
      expect(html).not_to include('innerHTML')
    end

    it 'draws the overview: counts by type, tags, minds, nodes and edges, with a link to PortableMind' do
      result = call('mind_explorer_overview')
      d = result['structuredContent']
      File.write(ENV['OVERVIEW_OUT'], JSON.pretty_generate(result)) if ENV['OVERVIEW_OUT']
      expect(d['memories'].pluck('id')).to include(ledger.id, dark.id, chain.id, hive.id, ctx.id)
      expect(d['type_counts']).to include('decision' => 1, 'fact' => 1, 'preference' => 1, 'learning' => 1, 'context' => 1)
      expect(d['top_tags'].first).to include('tag' => 'db', 'count' => 2)
      expect(d['minds']).to contain_exactly(include('id' => mind.id, 'name' => 'product-mind'))
      expect(d['edges'].map { |e| [e['source'], e['target'], e['type']] })
        .to contain_exactly([ledger.id, chain.id, 'depends_on'], [ledger.id, dark.id, 'related_to'], [chain.id, hive.id, 'references'])
      expect(d.dig('portablemind', 'open_url')).to be_present
      expect(result.dig('content', 0, 'text')).to start_with('Memory overview for the workspace: 5 memories')
      expect(d['memories'].find { |m| m['id'] == hive.id }['workspace_row']).to be(true)
      expect(LlmMemory.unscoped.where(tenant_id: tenant.id).sum(:access_count)).to eq(0) # the read wrote nothing
    end

    it 'narrows the overview to a mind' do
      expect(data('mind_explorer_overview', { mind_id: mind.id.to_s })['memories'].pluck('id')).not_to include(hive.id)
      expect(data('mind_explorer_overview', { mind_id: 'none' })['memories'].pluck('id')).to eq([hive.id])
    end

    it 'searches by query, type, tag, importance and mind, with the links among the matches' do
      by_query = data('mind_explorer_search', { query: 'ledger' })
      expect(by_query['memories'].pluck('id')).to contain_exactly(ledger.id, chain.id)
      expect(by_query['edges'].pluck('type')).to eq(['depends_on'])
      expect(data('mind_explorer_search', { memory_type: 'decision' })['memories'].pluck('id')).to eq([ledger.id])
      expect(data('mind_explorer_search', { tag: 'db' })['memories'].pluck('id')).to contain_exactly(ledger.id, chain.id)
      expect(data('mind_explorer_search', { min_importance: 0.65 })['memories'].pluck('id')).to contain_exactly(ledger.id, chain.id)
      expect(data('mind_explorer_search', { tag: 'process', mind_id: mind.id.to_s })['memories'].pluck('id')).to eq([ctx.id])
      unknown = call('mind_explorer_search', { memory_type: 'bogus' })
      expect(unknown.dig('content', 0, 'text')).to include('There is no memory type "bogus"')
      expect(data('mind_explorer_search', { query: 'zzz-nothing' })['memories']).to eq([])
    end

    it 'opens one memory with its 1-hop neighbours in both directions' do
      d = data('mind_explorer_detail', { id: chain.id })
      expect(d).to include('found' => true, 'focus_id' => chain.id)
      expect(d['focus']).to include('title' => 'Ledger rows are hash-chained', 'type' => 'fact', 'importance' => 0.7,
                                    'tags' => %w[db security], 'content' => 'Body of Ledger rows are hash-chained')
      expect(d['memories'].pluck('id')).to contain_exactly(chain.id, ledger.id, hive.id)
      expect(d['edges'].length).to eq(2)
      expect(data('mind_explorer_detail', { id: 999_999 })).to include('found' => false)
    end

    it 'boosts, re-tags and edits the person\'s own memory, and refuses anyone else\'s with a reason' do
      pinned = data('mind_explorer_boost', { id: ledger.id, importance: 1.5 })
      expect(pinned).to include('ok' => true, 'id' => ledger.id, 'replaced_id' => nil)
      expect(ledger.reload.importance_score).to eq(1.0) # clamped
      data('mind_explorer_boost', { id: ledger.id, tags: ['Arch', 'db', 'pinned'] })
      expect(ledger.reload.custom_fields).to include('tags' => %w[arch db pinned], 'content' => 'Body of Use Postgres for the ledger')
      edited = data('mind_explorer_boost', { id: ledger.id, content: 'Postgres 17 for the ledger' })
      expect(edited).to include('ok' => true, 'replaced_id' => ledger.id)
      expect(LlmMemory.find(edited['id']).content).to eq('Postgres 17 for the ledger')

      expect(data('mind_explorer_boost', { id: chain.id, importance: 0.1 })).to include('ok' => false, 'error' => /not yours to change/)
      expect(data('mind_explorer_boost', { id: hive.id, importance: 0.9 })).to include('ok' => false)
      expect(data('mind_explorer_boost', { id: ledger.id })).to include('ok' => false, 'error' => 'Nothing to change.')
      expect(chain.reload.importance_score).to eq(0.7)
    end

    it 'remembers a new memory, which the next overview shows' do
      saved = data('mind_explorer_remember', { title: 'Demo day is Friday', content: 'Show Mind Explorer.',
                                               memory_type: 'decision', importance: 0.8, tags: 'demo, Launch Plan',
                                               mind_id: mind.id.to_s })
      expect(saved).to include('ok' => true)
      row = LlmMemory.find(saved['id'])
      expect(row).to have_attributes(title: 'Demo day is Friday', importance_score: 0.8, llm_mind_id: mind.id)
      expect(row.custom_fields).to include('content' => 'Show Mind Explorer.', 'tags' => %w[demo launch-plan],
                                           'created_via' => 'mind_explorer')
      expect(data('mind_explorer_overview')['memories'].pluck('id')).to include(row.id)
      expect(data('mind_explorer_remember', { title: 'x', memory_type: 'nope' })).to include('ok' => false)
      expect(data('mind_explorer_remember', {})).to include('ok' => false)
    end

    it 'archives the person\'s own memory as forgotten, and refuses anyone else\'s' do
      expect(data('mind_explorer_archive', { id: dark.id })).to include('ok' => true)
      expect(LlmMemory.unscoped.find(dark.id)).to have_attributes(archived_reason: 'forgotten')
      expect(data('mind_explorer_search', { query: 'dark' })['memories']).to eq([])
      expect(data('mind_explorer_archive', { id: chain.id })).to include('ok' => false)
      expect(LlmMemory.find(chain.id).archived_at).to be_nil
    end

    it 'opens from the nav command inside PortableMind and asks before a writing button runs' do
      post '/api/v1/apps/mind_explorer/views/card/open', params: { command: 'mind_explorer.open' },
                                                          headers: jwt_headers(member, tenant), as: :json
      expect(response).to have_http_status(:ok), json.inspect[0, 600]
      expect(json['tools']).to contain_exactly(*%w[mind_explorer_overview mind_explorer_search mind_explorer_detail
                                                  mind_explorer_boost mind_explorer_remember mind_explorer_archive])
      expect(json['confirm_tools']).to contain_exactly('mind_explorer_boost', 'mind_explorer_remember', 'mind_explorer_archive')
      expect(json.dig('result', 'structuredContent', 'memories')).to be_present

      post '/api/v1/apps/mind_explorer/tools/mind_explorer_boost/call',
           params: { arguments: { id: ledger.id, importance: 0.95 } }, headers: jwt_headers(member, tenant), as: :json
      expect(response).to have_http_status(:conflict)
      post '/api/v1/apps/mind_explorer/tools/mind_explorer_boost/call',
           params: { arguments: { id: ledger.id, importance: 0.95 }, confirmed: true }, headers: jwt_headers(member, tenant), as: :json
      expect(response).to have_http_status(:ok)
      expect(json.dig('result', 'structuredContent')).to include('ok' => true)
      expect(ledger.reload.importance_score).to eq(0.95)

      post '/api/v1/apps/mind_explorer/tools/mind_explorer_detail/call',
           params: { arguments: { id: chain.id } }, headers: jwt_headers(member, tenant), as: :json
      expect(json.dig('result', 'structuredContent', 'focus_id')).to eq(chain.id)
    end
  end
end
