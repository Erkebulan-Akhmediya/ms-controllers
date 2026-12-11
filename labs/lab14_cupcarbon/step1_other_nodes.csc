atget id id
set recA 0
loop
receive m
rdata m rid type info
if((type=="A") && (recA==0))
	set recA 1
	if(info==id)
		mark 1
	else
		data d id "A" info
		send d
	end
end
